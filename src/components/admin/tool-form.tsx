"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { Category, Tool } from "@prisma/client";

const pricingModels = ["FREE", "FREEMIUM", "PAID", "ENTERPRISE", "OPEN_SOURCE"] as const;

function listToText(list: string[]) {
  return list.join("\n");
}
function textToList(text: string) {
  return text.split("\n").map((s) => s.trim()).filter(Boolean);
}

export function ToolForm({
  tool,
  categories,
}: {
  tool?: Tool & { alternatives?: { slug: string }[]; alternativeTo?: { slug: string }[] };
  categories: Category[];
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const isEdit = Boolean(tool);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    const form = new FormData(e.currentTarget);
    const payload = {
      name: form.get("name") as string,
      tagline: form.get("tagline") as string,
      description: form.get("description") as string,
      websiteUrl: form.get("websiteUrl") as string,
      docsUrl: (form.get("docsUrl") as string) || null,
      affiliateUrl: (form.get("affiliateUrl") as string) || null,
      logoUrl: form.get("logoUrl") as string,
      categoryId: form.get("categoryId") as string,
      pricingModel: form.get("pricingModel") as string,
      startingPrice: form.get("startingPrice") ? Number(form.get("startingPrice")) : null,
      features: textToList(form.get("features") as string),
      pros: textToList(form.get("pros") as string),
      cons: textToList(form.get("cons") as string),
      tags: textToList(form.get("tags") as string),
      useCases: textToList(form.get("useCases") as string),
      alternativeSlugs: textToList(form.get("alternativeSlugs") as string),
      featured: form.get("featured") === "on",
      verified: form.get("verified") === "on",
      // Starting score from a review site — blank clears it. Shown with its source on the site.
      externalRating: form.get("externalRating") ? Number(form.get("externalRating")) : null,
      externalRatingCount: form.get("externalRatingCount") ? Number(form.get("externalRatingCount")) : null,
      externalRatingSource: ((form.get("externalRatingSource") as string) || "").trim() || null,
      externalRatingUrl: ((form.get("externalRatingUrl") as string) || "").trim() || null,
      externalRatingAt: ((form.get("externalRatingAt") as string) || "") || null,
    };

    const res = await fetch(isEdit ? `/api/tools/${tool!.id}` : "/api/tools", {
      method: isEdit ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    setSaving(false);
    if (res.ok) {
      toast.success(isEdit ? "Tool updated" : "Tool created");
      router.push("/admin/tools");
      router.refresh();
    } else {
      const data = await res.json().catch(() => null);
      toast.error(typeof data?.error === "string" ? data.error : "Something went wrong. Check required fields.");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Name"><Input name="name" defaultValue={tool?.name} required /></Field>
        <Field label="Tagline"><Input name="tagline" defaultValue={tool?.tagline} required /></Field>
        <Field label="Website URL"><Input name="websiteUrl" type="url" defaultValue={tool?.websiteUrl} required /></Field>
        <Field label="Docs/Pricing URL (optional — also watched for changes)">
          <Input name="docsUrl" type="url" defaultValue={tool?.docsUrl ?? ""} placeholder="e.g. their /pricing page, if separate from the homepage" />
        </Field>
        <Field label="Affiliate URL (optional — used for outbound clicks when set)">
          <Input name="affiliateUrl" type="url" defaultValue={tool?.affiliateUrl ?? ""} placeholder="Leave blank until accepted into their affiliate program" />
        </Field>
        {tool && (
          <Field label="Outbound clicks">
            <p className="flex h-10 items-center text-sm text-[var(--color-muted)]">{tool.clickCount.toLocaleString("en-US")} total</p>
          </Field>
        )}
        <Field label="Logo URL"><Input name="logoUrl" type="url" defaultValue={tool?.logoUrl} required /></Field>
        <Field label="Category">
          <select name="categoryId" defaultValue={tool?.categoryId} required className="focus-ring h-10 w-full rounded-[14px] border border-[var(--color-border)] bg-white/[0.02] px-3.5 text-sm">
            <option value="" disabled>Select a category</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Pricing Model">
          <select name="pricingModel" defaultValue={tool?.pricingModel ?? "FREEMIUM"} className="focus-ring h-10 w-full rounded-[14px] border border-[var(--color-border)] bg-white/[0.02] px-3.5 text-sm">
            {pricingModels.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </Field>
        <Field label="Starting Price (USD/mo, blank = custom)">
          <Input name="startingPrice" type="number" step="0.01" defaultValue={tool?.startingPrice ?? undefined} />
        </Field>
        <Field label="Featured">
          <input type="checkbox" name="featured" defaultChecked={tool?.featured} className="h-5 w-5 accent-[var(--color-primary)]" />
        </Field>
        <Field label="Verified">
          <input type="checkbox" name="verified" defaultChecked={tool?.verified ?? true} className="h-5 w-5 accent-[var(--color-primary)]" />
        </Field>
      </div>

      <fieldset className="space-y-4 rounded-[14px] border border-[var(--color-border)] p-4">
        <legend className="px-1 text-sm font-semibold">Starting rating (from a review site)</legend>
        <p className="text-xs text-[var(--color-muted-2)]">
          Shown as the tool&rsquo;s rating until visitors review it, then blended with their reviews. It&rsquo;s always labeled
          with the source below. Only enter a number you&rsquo;ve seen yourself; leave blank for &ldquo;New&rdquo;.
          {tool && (
            <>
              {" "}Currently displayed: <strong>{tool.rating > 0 ? tool.rating.toFixed(2) : "—"}</strong> · {tool.reviewCount} real review
              {tool.reviewCount === 1 ? "" : "s"}.
            </>
          )}
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Rating (0–5)">
            <Input name="externalRating" type="number" step="0.1" min={0} max={5} defaultValue={tool?.externalRating ?? undefined} placeholder="e.g. 4.6" />
          </Field>
          <Field label="Number of reviews on that site">
            <Input name="externalRatingCount" type="number" min={0} defaultValue={tool?.externalRatingCount ?? undefined} placeholder="e.g. 2729" />
          </Field>
          <Field label="Source (required if a rating is set)">
            <Input name="externalRatingSource" defaultValue={tool?.externalRatingSource ?? ""} placeholder="e.g. G2" />
          </Field>
          <Field label="Date checked">
            <Input name="externalRatingAt" type="date" defaultValue={tool?.externalRatingAt ? new Date(tool.externalRatingAt).toISOString().slice(0, 10) : ""} />
          </Field>
        </div>
        <Field label="Link to the rating page (optional)">
          <Input name="externalRatingUrl" type="url" defaultValue={tool?.externalRatingUrl ?? ""} placeholder="https://www.g2.com/products/…/reviews" />
        </Field>
      </fieldset>

      <Field label="Description">
        <textarea name="description" defaultValue={tool?.description} required rows={4} className="focus-ring w-full rounded-[14px] border border-[var(--color-border)] bg-white/[0.02] p-3.5 text-sm" />
      </Field>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Features (one per line)">
          <textarea name="features" defaultValue={tool ? listToText(tool.features) : ""} rows={5} className="focus-ring w-full rounded-[14px] border border-[var(--color-border)] bg-white/[0.02] p-3.5 text-sm" />
        </Field>
        <Field label="Tags (one per line)">
          <textarea name="tags" defaultValue={tool ? listToText(tool.tags) : ""} rows={5} className="focus-ring w-full rounded-[14px] border border-[var(--color-border)] bg-white/[0.02] p-3.5 text-sm" />
        </Field>
        <Field label="Pros (one per line)">
          <textarea name="pros" defaultValue={tool ? listToText(tool.pros) : ""} rows={5} className="focus-ring w-full rounded-[14px] border border-[var(--color-border)] bg-white/[0.02] p-3.5 text-sm" />
        </Field>
        <Field label="Cons (one per line)">
          <textarea name="cons" defaultValue={tool ? listToText(tool.cons) : ""} rows={5} className="focus-ring w-full rounded-[14px] border border-[var(--color-border)] bg-white/[0.02] p-3.5 text-sm" />
        </Field>
        <Field label="Use Cases — what/who it's best for (one per line)">
          <textarea name="useCases" defaultValue={tool ? listToText(tool.useCases) : ""} rows={5} className="focus-ring w-full rounded-[14px] border border-[var(--color-border)] bg-white/[0.02] p-3.5 text-sm" />
        </Field>
        <Field label="Alternatives — other tool slugs in this directory (one per line)">
          <textarea
            name="alternativeSlugs"
            defaultValue={tool ? listToText([...new Set([...(tool.alternatives ?? []), ...(tool.alternativeTo ?? [])].map((t) => t.slug))]) : ""}
            rows={5}
            placeholder="e.g. chatgpt&#10;gemini"
            className="focus-ring w-full rounded-[14px] border border-[var(--color-border)] bg-white/[0.02] p-3.5 text-sm"
          />
        </Field>
      </div>

      <Button type="submit" disabled={saving}>{saving ? "Saving…" : isEdit ? "Save Changes" : "Create Tool"}</Button>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-[var(--color-muted)]">{label}</span>
      {children}
    </label>
  );
}
