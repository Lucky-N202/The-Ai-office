import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { pingIndexNow } from "@/lib/indexnow";
import { displayRating } from "@/lib/rating";

// NOTE: this file previously contained a copy of the collection route
// (GET list + POST) — so PATCH and DELETE returned 405 and admin edits/deletes
// silently failed. Restored from the last working version, plus the starting-
// rating fields and `verified`.

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tool = await prisma.tool.findUnique({ where: { id }, include: { category: true } });
  if (!tool) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(tool);
}

const updateToolSchema = z.object({
  name: z.string().min(1).optional(),
  tagline: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  websiteUrl: z.string().url().optional(),
  affiliateUrl: z.string().url().nullable().optional(),
  docsUrl: z.string().url().nullable().optional(),
  logoUrl: z.string().url().optional(),
  categoryId: z.string().min(1).optional(),
  pricingModel: z.enum(["FREE", "FREEMIUM", "PAID", "ENTERPRISE", "OPEN_SOURCE"]).optional(),
  startingPrice: z.number().nullable().optional(),
  features: z.array(z.string()).optional(),
  pros: z.array(z.string()).optional(),
  cons: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  useCases: z.array(z.string()).optional(),
  alternativeSlugs: z.array(z.string()).optional(),
  featured: z.boolean().optional(),
  verified: z.boolean().optional(),
  // Starting score from a third-party review site (see src/lib/rating.ts)
  externalRating: z.number().min(0).max(5).nullable().optional(),
  externalRatingCount: z.number().int().min(0).nullable().optional(),
  externalRatingSource: z.string().trim().max(60).nullable().optional(),
  externalRatingUrl: z.string().url().nullable().optional(),
  externalRatingAt: z
    .string()
    .nullable()
    .optional()
    .refine((v) => v == null || v === "" || !Number.isNaN(Date.parse(v)), "Invalid date"),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const parsed = updateToolSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const existing = await prisma.tool.findUnique({
    where: { id },
    select: { slug: true, categoryId: true, externalRatingSource: true },
  });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { alternativeSlugs, externalRatingAt, ...data } = parsed.data;

  // A starting score with no visible source would look like our own rating — require one.
  if (data.externalRating != null) {
    const source = data.externalRatingSource !== undefined ? data.externalRatingSource : existing.externalRatingSource;
    if (!source?.trim()) {
      return NextResponse.json({ error: "A starting rating needs a source (e.g. G2)." }, { status: 400 });
    }
  }

  // When the starting score changes, recompute the displayed rating from it plus the real reviews.
  let recomputed: { rating: number } | Record<string, never> = {};
  if (data.externalRating !== undefined) {
    const agg = await prisma.review.aggregate({ where: { toolId: id }, _avg: { rating: true }, _count: true });
    recomputed = {
      rating: displayRating({
        userAverage: agg._avg.rating ?? 0,
        userCount: agg._count,
        externalRating: data.externalRating,
      }),
    };
  }

  const tool = await prisma.tool.update({
    where: { id },
    data: {
      ...data,
      ...(externalRatingAt !== undefined ? { externalRatingAt: externalRatingAt ? new Date(externalRatingAt) : null } : {}),
      ...recomputed,
      // `set` replaces the full list from this tool's side each save —
      // simplest mental model for an admin re-editing this field, at the
      // cost of not touching links created from the *other* tool's side
      // (rendered via `alternativeTo` on the tool page regardless).
      ...(alternativeSlugs !== undefined ? { alternatives: { set: alternativeSlugs.map((s) => ({ slug: s })) } } : {}),
    },
  });

  // Pages are ISR-cached for up to an hour — refresh the ones this edit affects now.
  revalidatePath(`/browse/tools/${existing.slug}`);
  revalidatePath("/browse/tools/all");
  revalidatePath("/");
  revalidatePath(`/browse/categories/${tool.categoryId}`);
  void pingIndexNow([`/browse/tools/${tool.slug}`]);

  return NextResponse.json(tool);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const existing = await prisma.tool.findUnique({ where: { id }, select: { slug: true, categoryId: true } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.tool.delete({ where: { id } });

  revalidatePath(`/browse/tools/${existing.slug}`);
  revalidatePath("/browse/tools/all");
  revalidatePath("/");
  revalidatePath(`/browse/categories/${existing.categoryId}`);
  return NextResponse.json({ success: true });
}
