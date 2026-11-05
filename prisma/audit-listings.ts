/**
 * Audits every tool (and pending submission) for the things that make a
 * listing look broken: missing/dead logos, wrong cached ratings, and empty
 * detail fields. Prints a report and writes audit-report.json.
 *
 * READ-ONLY by default. With --fix it will:
 *   1. Recalculate each tool's displayed rating from its real reviews + its external starting score (if any).
 *   2. Replace a MISSING or UNREACHABLE logo with a Google favicon for the
 *      tool's site (lowest-quality but always works). Working logos are never touched.
 * It never invents ratings — a tool with no reviews stays at 0 and the UI shows "New".
 *
 * Run:
 *   npx tsx prisma/audit-listings.ts          # report only
 *   npx tsx prisma/audit-listings.ts --fix    # report, then apply the two fixes above
 */
import { writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { displayRating } from "../src/lib/rating";

const prisma = new PrismaClient();
const FIX = process.argv.includes("--fix");

type LogoStatus = "ok" | "missing" | "not-https" | "unreachable" | "not-an-image";

function isPrivateHost(host: string) {
  return /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
}

async function checkLogo(url: string | null | undefined): Promise<LogoStatus> {
  if (!url) return "missing";
  if (url.startsWith("/")) return "ok"; // local /public asset
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "missing";
  }
  if (parsed.protocol !== "https:") return "not-https";
  if (isPrivateHost(parsed.hostname)) return "unreachable";

  for (const method of ["HEAD", "GET"] as const) {
    try {
      const res = await fetch(url, { method, redirect: "follow", signal: AbortSignal.timeout(8000) });
      if (res.status === 405 && method === "HEAD") continue; // some CDNs reject HEAD
      if (!res.ok) return "unreachable";
      const type = res.headers.get("content-type") ?? "";
      if (type && !type.startsWith("image/") && !type.includes("octet-stream")) return "not-an-image";
      return "ok";
    } catch {
      if (method === "GET") return "unreachable";
    }
  }
  return "unreachable";
}

/** Runs `fn` over `items` with a small worker pool so we don't hammer anyone's CDN. */
async function pool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]!);
      }
    })
  );
  return out;
}

const faviconFor = (websiteUrl: string) => {
  try {
    return `https://www.google.com/s2/favicons?domain=${new URL(websiteUrl).hostname}&sz=128`;
  } catch {
    return null;
  }
};

async function main() {
  const [tools, reviewAgg, pending] = await Promise.all([
    prisma.tool.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true, name: true, slug: true, websiteUrl: true, logoUrl: true, rating: true, reviewCount: true, externalRating: true,
        tagline: true, features: true, useCases: true, pros: true, cons: true,
      },
    }),
    prisma.review.groupBy({ by: ["toolId"], _avg: { rating: true }, _count: true }),
    prisma.toolSubmission.findMany({ where: { status: "PENDING" }, select: { id: true, name: true, logoUrl: true } }),
  ]);

  console.log(`Checking ${tools.length} tools' logos (this makes real HTTP requests)…`);
  const logoStatus = await pool(tools, 6, (t) => checkLogo(t.logoUrl));

  type Agg = { rating: number; count: number };
  const actual = new Map<string, Agg>(
    reviewAgg.map((r): [string, Agg] => [r.toolId, { rating: r._avg.rating ?? 0, count: r._count }])
  );
  const round = (n: number) => Math.round(n * 100) / 100;

  const badLogos: { name: string; slug: string; logoUrl: string | null; problem: LogoStatus }[] = [];
  const ratingMismatches: { name: string; slug: string; stored: string; actual: string }[] = [];
  const thin: { name: string; missing: string[] }[] = [];
  let unreviewed = 0;

  const logoFixes: { id: string; logoUrl: string }[] = [];
  const ratingFixes: { id: string; rating: number; reviewCount: number }[] = [];

  tools.forEach((t, i) => {
    const status = logoStatus[i]!;
    if (status !== "ok") {
      badLogos.push({ name: t.name, slug: t.slug, logoUrl: t.logoUrl, problem: status });
      const fallback = faviconFor(t.websiteUrl);
      if (fallback) logoFixes.push({ id: t.id, logoUrl: fallback });
    }

    const a: Agg = actual.get(t.id) ?? { rating: 0, count: 0 };
    if (a.count === 0) unreviewed++;
    // Expected displayed rating = external starting score blended with real reviews.
    const expected = displayRating({ userAverage: a.rating, userCount: a.count, externalRating: t.externalRating });
    if (round(expected) !== round(t.rating) || a.count !== t.reviewCount) {
      ratingMismatches.push({
        name: t.name, slug: t.slug,
        stored: `${round(t.rating)} (${t.reviewCount})`,
        actual: `${round(expected)} (${a.count})`,
      });
      ratingFixes.push({ id: t.id, rating: expected, reviewCount: a.count });
    }

    const missing = [
      t.features.length < 2 && "features(<2)",
      t.useCases.length === 0 && "useCases",
      t.pros.length === 0 && "pros",
      t.cons.length === 0 && "cons",
      t.tagline.trim().length < 15 && "tagline",
    ].filter(Boolean) as string[];
    if (missing.length) thin.push({ name: t.name, missing });
  });

  const pendingNoLogo = pending.filter((p) => !p.logoUrl).map((p) => p.name);

  console.log(`\n=== LOGOS: ${badLogos.length} of ${tools.length} need attention ===`);
  badLogos.forEach((b) => console.log(`  ${b.name} (${b.slug}) — ${b.problem} — ${b.logoUrl ?? "(none)"}`));
  console.log(`\n=== RATINGS: ${ratingMismatches.length} tools have a stale cached rating; ${unreviewed} tools have no reviews yet (shown as "New") ===`);
  ratingMismatches.forEach((r) => console.log(`  ${r.name}: stored ${r.stored} → actual ${r.actual}`));
  console.log(`\n=== DETAILS: ${thin.length} tools have gaps ===`);
  thin.forEach((t) => console.log(`  ${t.name}: ${t.missing.join(", ")}`));
  console.log(`\n=== PENDING SUBMISSIONS without a logo: ${pendingNoLogo.length} ===`);
  pendingNoLogo.forEach((n) => console.log(`  ${n}`));

  writeFileSync("audit-report.json", JSON.stringify({ badLogos, ratingMismatches, thin, pendingNoLogo }, null, 2));
  console.log("\nFull report written to audit-report.json");

  if (!FIX) {
    console.log("\nRead-only run. Re-run with --fix to repair logos and recalculate ratings.");
    return;
  }

  for (const f of ratingFixes) await prisma.tool.update({ where: { id: f.id }, data: { rating: f.rating, reviewCount: f.reviewCount } });
  for (const f of logoFixes) await prisma.tool.update({ where: { id: f.id }, data: { logoUrl: f.logoUrl } });
  console.log(`\nFixed: ${ratingFixes.length} ratings recalculated, ${logoFixes.length} logos replaced with a favicon.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
