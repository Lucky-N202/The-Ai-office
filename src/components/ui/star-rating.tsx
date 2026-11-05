import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

export function StarRating({ rating, size = 14 }: { rating: number; size?: number }) {
  return (
    <div className="flex items-center gap-0.5" aria-label={`Rated ${rating} out of 5`}>
      {Array.from({ length: 5 }).map((_, i) => {
        const filled = i < Math.round(rating);
        return (
          <Star
            key={i}
            size={size}
            className={cn(filled ? "fill-[var(--color-primary)] text-[var(--color-primary)]" : "text-[var(--color-border-hover)]")}
          />
        );
      })}
    </div>
  );
}

/**
 * Stars + count for a tool. A tool with no reviews (every freshly approved
 * submission) shows a "New" marker instead of five empty stars, which read as
 * "rated 0" rather than "not rated yet".
 */
export function RatingSummary({
  rating,
  reviewCount,
  size = 14,
  variant = "compact",
  externalSource,
}: {
  rating: number;
  reviewCount: number;
  size?: number;
  variant?: "compact" | "detailed";
  /** Where the starting score came from (e.g. "G2"). Shown while there are no real reviews yet. */
  externalSource?: string | null;
}) {
  if (reviewCount <= 0 && rating > 0 && externalSource) {
    return (
      <div className="flex items-center gap-2" title={`Starting score from ${externalSource} — updates as visitors review`}>
        <StarRating rating={rating} size={size} />
        <span className="text-xs text-[var(--color-muted-2)]">
          {rating.toFixed(1)} · via {externalSource}
        </span>
      </div>
    );
  }
  if (reviewCount <= 0) {
    return (
      <span className="rounded-full border border-[var(--color-border)] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[var(--color-muted-2)]">
        {variant === "compact" ? "New" : "No reviews yet"}
      </span>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <StarRating rating={rating} size={size} />
      <span className="text-xs text-[var(--color-muted-2)]">
        {variant === "compact"
          ? `(${reviewCount.toLocaleString("en-US")})`
          : `${rating.toFixed(1)} (${reviewCount.toLocaleString("en-US")} ${reviewCount === 1 ? "review" : "reviews"})`}
      </span>
    </div>
  );
}
