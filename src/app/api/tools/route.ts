import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/utils";
import { pingIndexNow } from "@/lib/indexnow";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const limit = Math.min(Number(searchParams.get("limit") ?? 50), 500);
  const categoryId = searchParams.get("categoryId") ?? undefined;
  const idsParam = searchParams.get("ids");
  const ids = idsParam ? idsParam.split(",").filter(Boolean) : undefined;

  const tools = await prisma.tool.findMany({
    where: {
      ...(categoryId ? { categoryId } : {}),
      ...(ids ? { id: { in: ids } } : {}),
    },
    include: { category: { select: { id: true, name: true, slug: true, color: true, icon: true } } },
    orderBy: { rating: "desc" },
    take: limit,
  });

  return NextResponse.json(tools);
}

const createToolSchema = z.object({
  name: z.string().min(1),
  tagline: z.string().min(1),
  description: z.string().min(1),
  websiteUrl: z.string().url(),
  affiliateUrl: z.string().url().nullable().optional(),
  docsUrl: z.string().url().nullable().optional(),
  logoUrl: z.string().url(),
  categoryId: z.string().min(1),
  pricingModel: z.enum(["FREE", "FREEMIUM", "PAID", "ENTERPRISE", "OPEN_SOURCE"]).default("FREEMIUM"),
  startingPrice: z.number().nullable().optional(),
  features: z.array(z.string()).default([]),
  pros: z.array(z.string()).default([]),
  cons: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  useCases: z.array(z.string()).default([]),
  // Slugs of other tools in the catalog, resolved to a relation connect below
  // — not a column on Tool itself.
  alternativeSlugs: z.array(z.string()).default([]),
  featured: z.boolean().default(false),
  verified: z.boolean().default(true),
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

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  const parsed = createToolSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { alternativeSlugs, externalRatingAt, ...data } = parsed.data;
  if (data.externalRating != null && !data.externalRatingSource?.trim()) {
    return NextResponse.json({ error: "A starting rating needs a source (e.g. G2)." }, { status: 400 });
  }
  const slug = slugify(data.name);
  const tool = await prisma.tool.create({
    data: {
      ...data,
      externalRatingAt: externalRatingAt ? new Date(externalRatingAt) : null,
      // No reviews yet, so the displayed rating is just the starting score (or 0 → shown as "New").
      rating: data.externalRating ?? 0,
      slug,
      ...(alternativeSlugs.length > 0 ? { alternatives: { connect: alternativeSlugs.map((s) => ({ slug: s })) } } : {}),
    },
  });

  revalidatePath("/browse/tools/all");
  revalidatePath("/");
  void pingIndexNow([`/browse/tools/${tool.slug}`]);

  return NextResponse.json(tool, { status: 201 });
}
