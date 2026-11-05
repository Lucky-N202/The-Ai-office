/**
 * How many "virtual reviews" the external starting score is worth. With 5, one
 * real 1-star review moves a 4.6 starting score to ~3.9, and after ~25 real
 * reviews the community's opinion makes up over 80% of the displayed number.
 */
export const EXTERNAL_PRIOR_WEIGHT = 5;

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The rating we DISPLAY and sort by.
 *  - no reviews yet  -> the external starting score (or 0 if there isn't one)
 *  - reviews, no external score -> plain average of real reviews
 *  - both -> Bayesian average: the external score acts as a prior that real
 *    reviews gradually outweigh.
 * Pure function (no imports) so scripts under prisma/ can use it too.
 */
export function displayRating(opts: {
  userAverage: number;
  userCount: number;
  externalRating?: number | null;
}): number {
  const { userAverage, userCount, externalRating } = opts;
  if (userCount <= 0) return round2(externalRating ?? 0);
  if (externalRating == null) return round2(userAverage);
  return round2(
    (EXTERNAL_PRIOR_WEIGHT * externalRating + userCount * userAverage) / (EXTERNAL_PRIOR_WEIGHT + userCount)
  );
}
