import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { generateWeeklyDigest } from "@/lib/newsletter/generate-digest";
import { generateToolSpotlight } from "@/lib/newsletter/generate-spotlight";
import { passesPublishChecks } from "@/lib/newsletter/util";
import { sendArticleToSubscribers } from "@/lib/newsletter/send";
import { isFirstMondayOfMonth, runMonthlyComparison } from "@/lib/newsletter/run-comparison";
import { pingIndexNow } from "@/lib/indexnow";
import { notifyAdminOfPendingChange } from "@/lib/intelligence/notify";
import { getSiteUrl } from "@/lib/site";
import { ensureUniqueSlug } from "@/lib/articles";

export const maxDuration = 60;

// Need at least this many real changes/new tools for a "what changed" roundup.
// Below it, the week gets a grounded tool spotlight instead — so there is
// still a post every week, without padding a thin digest.
const MIN_DIGEST_ITEMS = Number(process.env.DIGEST_MIN_ITEMS ?? 3);

// The comparison draft is a second AI call. Only start it if this much of the
// function's 60s budget is still unspent, so it can never push the (more
// important) weekly post past the timeout.
const COMPARISON_MUST_START_BEFORE_MS = 30_000;

type WeeklyResult = Record<string, unknown> & { failed?: boolean };

/** The weekly post: roundup when there's real news, tool spotlight otherwise. */
async function runWeeklyPost(): Promise<WeeklyResult> {
  let post: { title: string; slug: string; excerpt: string; content: string; toolNames: string[] } | null = null;
  let kind: "digest" | "spotlight" = "digest";

  const digest = await generateWeeklyDigest();
  if (digest && digest.itemCount >= MIN_DIGEST_ITEMS) {
    post = digest;
  } else {
    post = await generateToolSpotlight();
    kind = "spotlight";
  }

  if (!post) {
    return { created: false, reason: "nothing to report and no spotlight candidate, or AI unavailable" };
  }

  const autoPublish =
    process.env.AUTO_PUBLISH_DIGEST === "true" && passesPublishChecks(post.content, post.toolNames);

  let article;
  try {
    article = await prisma.article.create({
      data: {
        title: post.title,
        slug: await ensureUniqueSlug(post.slug),
        excerpt: post.excerpt,
        content: post.content,
        status: autoPublish ? "PUBLISHED" : "DRAFT",
        publishedAt: autoPublish ? new Date() : null,
        aiGenerated: true,
        coverImage: "/blog-covers/weekly-roundup-default.png",
      },
    });
  } catch (err) {
    // Report the real reason in the cron log instead of an opaque 500.
    console.error("weekly-digest: failed to save article", err);
    return { created: false, failed: true, error: err instanceof Error ? err.message : "Failed to save article" };
  }

  let newsletter: unknown = null;
  if (autoPublish) {
    revalidatePath("/blog");
    revalidatePath(`/blog/${article.slug}`);
    revalidatePath("/sitemap.xml");
    revalidatePath("/rss.xml");
    void pingIndexNow(["/blog", `/blog/${article.slug}`]);
    if (process.env.AUTO_SEND_NEWSLETTER === "true") {
      newsletter = await sendArticleToSubscribers(article);
    }
  }

  await notifyAdminOfPendingChange({
    toolName: kind === "digest" ? "Weekly Digest" : "Tool Spotlight",
    summary: autoPublish
      ? `Published automatically: "${post.title}". Unpublish it from /admin/articles if anything looks off.`
      : `A new AI-drafted article "${post.title}" is ready for review.`,
    changeType: "article",
    confidence: 0,
    reviewUrl: `${getSiteUrl()}/admin/articles/${article.id}`,
  });

  return { created: true, kind, published: autoPublish, articleId: article.id, title: post.title, newsletter };
}

/**
 * Weekly post. Default behavior is unchanged (saves a DRAFT and nudges you).
 * Set AUTO_PUBLISH_DIGEST=true to publish automatically when the post passes
 * the quality checks; anything that fails stays a draft for review.
 * Emailing subscribers is a separate opt-in: AUTO_SEND_NEWSLETTER=true.
 *
 * Also drafts the monthly comparison post on the first Monday of each month
 * (this used to be its own cron job; merged to stay within Vercel Hobby's
 * 2-cron limit). Add ?comparison=1 to force it on any run when testing.
 */
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const started = Date.now();
  const weekly = await runWeeklyPost();

  let comparison: Record<string, unknown> | null = null;
  const wantsComparison = isFirstMondayOfMonth() || req.nextUrl.searchParams.get("comparison") === "1";
  if (wantsComparison) {
    if (Date.now() - started < COMPARISON_MUST_START_BEFORE_MS) {
      try {
        comparison = await runMonthlyComparison();
      } catch (err) {
        console.error("weekly-digest: comparison step failed", err);
        comparison = { created: false, error: err instanceof Error ? err.message : "comparison failed" };
      }
    } else {
      comparison = {
        created: false,
        skipped: "not enough time left in this run — trigger /api/cron/monthly-comparison manually",
      };
    }
  }

  const { failed, ...rest } = weekly;
  return NextResponse.json({ ...rest, comparison }, { status: failed ? 500 : 200 });
}
