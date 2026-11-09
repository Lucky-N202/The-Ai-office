import { z } from "zod";
import { prisma } from "@/lib/prisma";

/**
 * Cover images are either a local path under /public (what the weekly cron
 * and the form's own placeholder use, e.g. "/blog-covers/foo.png") or a full
 * https:// URL. The API used to require z.string().url(), which rejects local
 * paths — so saving ANY AI-drafted article (cover "/blog-covers/weekly-roundup-
 * default.png") failed with a 400.
 */
export const coverImageSchema = z
  .string()
  .trim()
  .refine(
    (v) => (v.startsWith("/") && !v.startsWith("//")) || /^https:\/\/\S+$/.test(v),
    "Use a local path like /blog-covers/name.png or a full https:// URL"
  )
  .nullable()
  .optional();

/** Appends -2, -3, … until the slug is free, so a repeated title never throws a unique-constraint error. */
export async function ensureUniqueSlug(base: string): Promise<string> {
  const root = base || "article";
  let slug = root;
  for (let i = 2; (await prisma.article.count({ where: { slug } })) > 0; i++) {
    slug = `${root}-${i}`;
  }
  return slug;
}
