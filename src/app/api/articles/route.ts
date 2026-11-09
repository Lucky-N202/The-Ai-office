import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { slugify } from "@/lib/utils";
import { coverImageSchema, ensureUniqueSlug } from "@/lib/articles";

/** One readable sentence for the admin toast instead of a nested zod object. */
function firstProblem(err: z.ZodError): string {
  const issue = err.issues[0];
  return issue ? `${issue.path.join(".") || "Form"}: ${issue.message}` : "Invalid input.";
}

const createArticleSchema = z.object({
  title: z.string().min(1).max(140),
  excerpt: z.string().min(1).max(300),
  content: z.string().min(1),
  coverImage: coverImageSchema,
});

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = createArticleSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: firstProblem(parsed.error) }, { status: 400 });

  const article = await prisma.article.create({
    data: { ...parsed.data, slug: await ensureUniqueSlug(slugify(parsed.data.title)), status: "DRAFT" },
  });

  return NextResponse.json(article, { status: 201 });
}
