import { prisma } from "@/lib/prisma";
import { generateComparisonPost } from "@/lib/newsletter/generate-comparison";
import { notifyAdminOfPendingChange } from "@/lib/intelligence/notify";
import { getSiteUrl } from "@/lib/site";
import { ensureUniqueSlug } from "@/lib/articles";

/** True on the first Monday of a month (UTC) — the one weekly run each month that also drafts a comparison. */
export function isFirstMondayOfMonth(d: Date = new Date()): boolean {
  return d.getUTCDay() === 1 && d.getUTCDate() <= 7;
}

/**
 * Drafts one AI comparison post for a tool pairing that hasn't been covered yet.
 * Always a DRAFT — never auto-publishes. Shared by the weekly cron (first Monday
 * of the month) and the standalone /api/cron/monthly-comparison route (manual runs).
 */
export async function runMonthlyComparison(): Promise<Record<string, unknown>> {
  const draft = await generateComparisonPost();
  if (!draft) {
    return { created: false, reason: "no uncovered tool pairing found, or AI unavailable" };
  }

  let article;
  try {
    article = await prisma.article.create({
      data: {
        title: draft.title,
        slug: await ensureUniqueSlug(draft.slug),
        excerpt: draft.excerpt,
        content: draft.content,
        status: "DRAFT",
        aiGenerated: true,
        // Generic fallback — swap for a custom cover before publishing if you want one.
        coverImage: "/blog-covers/weekly-roundup-default.png",
      },
    });
  } catch (err) {
    console.error("comparison: failed to save article", err);
    return { created: false, error: err instanceof Error ? err.message : "Failed to save article" };
  }

  await notifyAdminOfPendingChange({
    toolName: "Comparison Post",
    summary: `A new AI-drafted comparison post "${draft.title}" is ready for review.`,
    changeType: "comparison-article",
    confidence: 0,
    reviewUrl: `${getSiteUrl()}/admin/articles/${article.id}`,
  });

  return { created: true, articleId: article.id, title: draft.title };
}
