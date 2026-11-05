"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const PRICING_MODELS = [
  { value: "FREEMIUM", label: "Freemium (free plan + paid upgrades)" },
  { value: "FREE", label: "Free" },
  { value: "PAID", label: "Paid" },
  { value: "ENTERPRISE", label: "Enterprise / contact sales" },
  { value: "OPEN_SOURCE", label: "Open source" },
] as const;

const controlClass =
  "focus-ring w-full rounded-[14px] border border-[var(--color-border)] bg-white/[0.02] p-3.5 text-sm";

/** One item per line -> trimmed, non-empty array. */
const lines = (v: FormDataEntryValue | null) =>
  String(v ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

/** Comma- or newline-separated -> trimmed, non-empty array. */
const csv = (v: FormDataEntryValue | null) =>
  String(v ?? "")
    .split(/[,\n]/)
    .map((l) => l.trim())
    .filter(Boolean);

export function SubmitForm({ categories }: { categories: { id: string; name: string }[] }) {
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [pricingModel, setPricingModel] = useState<string>("FREEMIUM");

  const hasPrice = pricingModel === "FREEMIUM" || pricingModel === "PAID";

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatus("submitting");
    setError(null);
    const form = new FormData(e.currentTarget);

    const price = String(form.get("startingPrice") ?? "").trim();
    const docsUrl = String(form.get("docsUrl") ?? "").trim();

    const payload = {
      name: form.get("name") as string,
      tagline: form.get("tagline") as string,
      description: form.get("description") as string,
      websiteUrl: form.get("websiteUrl") as string,
      logoUrl: form.get("logoUrl") as string,
      categoryId: form.get("categoryId") as string,
      submitterEmail: form.get("submitterEmail") as string,
      docsUrl: docsUrl || undefined,
      pricingModel: form.get("pricingModel") as string,
      startingPrice: hasPrice && price !== "" ? Number(price) : undefined,
      features: lines(form.get("features")),
      useCases: lines(form.get("useCases")),
      pros: lines(form.get("pros")),
      cons: lines(form.get("cons")),
      tags: csv(form.get("tags")),
      company: form.get("company") as string, // honeypot, left empty by real users
    };

    const res = await fetch("/api/submissions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      setStatus("success");
      return;
    }
    const data = await res.json().catch(() => null);
    // 409 (already listed) and 429 (rate limit) carry a human-readable message.
    if (typeof data?.error === "string") {
      setError(data.error);
    } else if (data?.error) {
      setError("Please check your inputs — each list needs short items (features need at least 2, best-for at least 1).");
    } else {
      setError("Something went wrong. Please try again.");
    }
    setStatus("error");
  }

  if (status === "success") {
    return (
      <div className="card-surface flex flex-col items-center gap-3 p-10 text-center">
        <CheckCircle2 size={28} className="text-[var(--color-primary)]" />
        <p className="font-medium">Thanks — we&rsquo;ve got it!</p>
        <p className="text-sm text-[var(--color-muted)]">Our team will review your submission and follow up by email if we have questions.</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Field label="Tool name"><Input name="name" required maxLength={80} /></Field>
      <Field label="One-line tagline"><Input name="tagline" required maxLength={140} placeholder="What does it do, in one sentence?" /></Field>
      <Field label="Description">
        <textarea name="description" required maxLength={2000} rows={4} className={controlClass} />
      </Field>
      <Field label="Website URL"><Input name="websiteUrl" type="url" required placeholder="https://" /></Field>
      <Field label="Logo URL">
        <Input name="logoUrl" type="url" required placeholder="https://.../logo.png" />
      </Field>
      <Field label="Category">
        <select name="categoryId" required defaultValue="" className={controlClass}>
          <option value="" disabled>Select a category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </Field>

      <fieldset className="space-y-4 border-t border-[var(--color-border)] pt-5">
        <legend className="mb-1 text-sm font-semibold">Pricing</legend>
        <Field label="Pricing model">
          <select
            name="pricingModel"
            required
            value={pricingModel}
            onChange={(e) => setPricingModel(e.target.value)}
            className={controlClass}
          >
            {PRICING_MODELS.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </Field>
        {hasPrice && (
          <Field label="Starting price (USD per month, optional)">
            <Input name="startingPrice" type="number" min={0} step="0.01" placeholder="e.g. 20" />
          </Field>
        )}
        <Field label="Pricing page URL (optional)">
          <Input name="docsUrl" type="url" placeholder="https://yourtool.com/pricing" />
          <Hint>We use this to keep your listing&rsquo;s pricing accurate when it changes.</Hint>
        </Field>
      </fieldset>

      <fieldset className="space-y-4 border-t border-[var(--color-border)] pt-5">
        <legend className="mb-1 text-sm font-semibold">What it does</legend>
        <Field label="Key features (one per line, at least 2)">
          <textarea
            name="features"
            required
            rows={4}
            className={controlClass}
            placeholder={"Generates long-form drafts\nBrand voice training\nTeam collaboration"}
          />
        </Field>
        <Field label="Best for (one per line, at least 1)">
          <textarea
            name="useCases"
            required
            rows={3}
            className={controlClass}
            placeholder={"Marketing teams producing weekly content\nFreelancers drafting client proposals"}
          />
        </Field>
        <Field label="Pros (one per line, optional)">
          <textarea name="pros" rows={3} className={controlClass} placeholder="What it does really well" />
        </Field>
        <Field label="Cons (one per line, optional)">
          <textarea name="cons" rows={3} className={controlClass} placeholder="Honest limitations — listings with balanced pros and cons earn more trust" />
        </Field>
        <Field label="Tags (comma-separated, optional)">
          <Input name="tags" placeholder="writing, seo, marketing" />
        </Field>
      </fieldset>

      <Field label="Your email"><Input name="submitterEmail" type="email" required placeholder="So we can follow up if needed" /></Field>

      {/* Honeypot — hidden from real users via CSS, bots that auto-fill every field will trip it. */}
      <div className="hidden" aria-hidden="true">
        <label>
          Company
          <input name="company" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}

      <Button type="submit" disabled={status === "submitting"} className="w-full">
        {status === "submitting" ? "Submitting…" : "Submit for Review"}
      </Button>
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

function Hint({ children }: { children: React.ReactNode }) {
  return <span className="mt-1.5 block text-xs text-[var(--color-muted-2)]">{children}</span>;
}
