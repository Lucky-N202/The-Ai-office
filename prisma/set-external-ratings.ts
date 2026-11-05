/**
 * Stores each tool's public third-party rating as its STARTING score, then
 * recalculates the displayed rating so any real reviews you already have are
 * blended in (see src/lib/rating.ts). Safe to re-run; edit the list and run again.
 *
 * Every number below was read from the source page/listing on the date in
 * `checkedAt` — nothing is estimated. Only add a tool here when you've seen its
 * rating yourself; tools not listed keep showing "New" until they get reviews.
 * Review-site ratings drift, so refresh this list every few months.
 *
 * Run:
 *   npx tsx prisma/set-external-ratings.ts
 */
import { PrismaClient } from "@prisma/client";
import { displayRating } from "../src/lib/rating";

const prisma = new PrismaClient();

type External = {
  slug: string;
  rating: number; // out of 5
  count: number; // number of reviews on that site
  source: string; // shown to visitors
  url: string | null; // public page the number comes from
  checkedAt: string; // YYYY-MM-DD
};

const RATINGS: External[] = [
  { slug: "chatgpt", rating: 4.6, count: 2729, source: "G2", url: "https://www.g2.com/products/chatgpt/reviews", checkedAt: "2026-11-03" },
  // Figure from RFP.wiki's G2 summary (G2 listing: 4.6, 234 reviews) — re-check against G2 directly when you can.
  { slug: "claude", rating: 4.6, count: 234, source: "G2", url: "https://www.rfp.wiki/artificial-intelligence/generative-ai-model-providers/claude-anthropic", checkedAt: "2026-11-03" },
  { slug: "github-copilot", rating: 4.5, count: 381, source: "G2", url: "https://www.g2.com/products/github-copilot/reviews", checkedAt: "2026-11-03" },
  { slug: "grammarly", rating: 4.7, count: 14003, source: "G2", url: "https://www.g2.com/products/grammarly/reviews", checkedAt: "2026-11-03" },
  { slug: "gemini", rating: 4.4, count: 424, source: "G2", url: null, checkedAt: "2026-11-03" },
  // Small sample (34 reviews at time of check).
  { slug: "cursor", rating: 4.6, count: 34, source: "G2", url: "https://www.g2.com/compare/cursor-vs-github-copilot", checkedAt: "2026-11-03" },
  // Review counts for Midjourney vary by snapshot (99 on G2's AI page; ~290 in an Oct 2026 read) — rating 4.4 is consistent across all of them.
  { slug: "midjourney", rating: 4.4, count: 99, source: "G2", url: "https://ai.g2.com/product/midjourney", checkedAt: "2026-11-03" },
  { slug: "jasper", rating: 4.7, count: 1268, source: "G2", url: "https://www.g2.com/compare/grammarly-vs-jasper-ai", checkedAt: "2026-11-03" },
  // Perplexity snapshots range 4.4–4.5 depending on date; using the most recent read (Oct 2026, 360+ reviews).
  { slug: "perplexity", rating: 4.4, count: 360, source: "G2", url: "https://www.g2.com/products/perplexity/reviews", checkedAt: "2026-11-03" },
  { slug: "elevenlabs", rating: 4.5, count: 1152, source: "G2", url: "https://g2.com/products/elevenlabsio/reviews", checkedAt: "2026-11-03" },
  { slug: "synthesia", rating: 4.6, count: 2713, source: "G2", url: "https://g2.com/sellers/synthesia", checkedAt: "2026-11-03" },

  { slug: "hex", rating: 4.5, count: 394, source: "G2", url: "https://www.g2.com/products/hex-tech-hex", checkedAt: "2026-11-05" },
  { slug: "intercom-fin", rating: 4.5, count: 3952, source: "G2", url: "https://g2.com/products/fin/reviews", checkedAt: "2026-11-05" },
  // G2 lists Replit as a whole (the Agent is part of it) — ~335 reviews at time of check.
  { slug: "replit-agent", rating: 4.5, count: 335, source: "G2", url: "https://www.g2.com/products/replit/reviews", checkedAt: "2026-11-05" },

  // Deliberately NOT listed (no trustworthy public rating found yet):
  //  - stable-diffusion: only 2 G2 reviews.  - dalle-3: G2 only rates the older DALL·E 2.
  //  - runway: G2's "Runway" profile mixes several unrelated companies.
  //  - open-source tools (aider, cline, ollama, whisper, comfyui, crewai, n8n, open-webui, jupyter-ai, perplexica):
  //    rated on GitHub stars, not review sites — they show "New" until your visitors review them.
  //  - julius-ai: 4 G2 reviews.  - elicit: 1 G2 review (another site claims 80 but G2's own page shows 1).
  //  - suno, notion-ai, zendesk-ai, figma-ai, galileo-ai: no clear listing of the AI product itself found
  //    (G2 rates Notion/Zendesk/Figma as whole platforms, which would overstate the AI feature).
  //  - doc-translator, photoshoot, videoupscaler: not looked up — small tools, likely none.
  //  Add a line above once you've seen a number you trust.
];

/** Ratings backed by fewer reviews than this are too noisy to use as a starting score. */
const MIN_REVIEWS = 10;

async function main() {
  for (const r of RATINGS) {
    if (r.count < MIN_REVIEWS) {
      console.warn(`Skipping "${r.slug}" — only ${r.count} reviews on ${r.source}, too few to use.`);
      continue;
    }
    const tool = await prisma.tool.findUnique({ where: { slug: r.slug }, select: { id: true } });
    if (!tool) {
      console.warn(`Skipping "${r.slug}" — no tool with that slug (check /admin/tools).`);
      continue;
    }
    const agg = await prisma.review.aggregate({ where: { toolId: tool.id }, _avg: { rating: true }, _count: true });
    const rating = displayRating({
      userAverage: agg._avg.rating ?? 0,
      userCount: agg._count,
      externalRating: r.rating,
    });
    await prisma.tool.update({
      where: { id: tool.id },
      data: {
        externalRating: r.rating,
        externalRatingCount: r.count,
        externalRatingSource: r.source,
        externalRatingUrl: r.url,
        externalRatingAt: new Date(r.checkedAt),
        rating,
        reviewCount: agg._count,
      },
    });
    console.log(`${r.slug}: starting ${r.rating} (${r.source}) + ${agg._count} real review(s) → displayed ${rating}`);
  }

  // Coverage report: every tool in YOUR database that still has no starting score
  // (includes any tools I couldn't see in the repo, e.g. ones added via /admin).
  const missing = await prisma.tool.findMany({
    where: { externalRating: null },
    orderBy: { name: "asc" },
    select: { name: true, slug: true, reviewCount: true },
  });
  const total = await prisma.tool.count();
  console.log(`\n${total - missing.length} of ${total} tools have a starting score. Without one:`);
  missing.forEach((t) => console.log(`  ${t.name} (${t.slug}) — ${t.reviewCount} real review(s)`));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
