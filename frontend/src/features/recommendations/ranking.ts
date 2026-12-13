export interface RecommendationCandidate {
  id: string;
  rating: number | null;
  reviewCount: number;
  priceMinor: number | null;
  sameCity?: boolean;
  sameCountry?: boolean;
  available?: boolean;
  active?: boolean;
  departureDate?: string;
}

export interface RecommendationContext {
  cityId?: string;
  countryCode?: string;
  budgetMinor?: number;
  excludedIds?: ReadonlySet<string>;
  today?: string;
}

/** Explicitly weighted, deterministic ranking; excludes unavailable, inactive, past-dated and already-booked items. */
export function rankRecommendations<T extends RecommendationCandidate>(
  candidates: readonly T[],
  context: RecommendationContext = {},
): T[] {
  const today = context.today ?? new Date().toISOString().slice(0, 10);
  return candidates
    .filter((item) => item.active !== false && item.available !== false)
    .filter((item) => !context.excludedIds?.has(item.id))
    .filter((item) => !item.departureDate || item.departureDate >= today)
    .slice()
    .sort((a, b) => score(b, context) - score(a, context) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Rating (60%), review confidence (20%), destination match (10%), and budget fit (10%). */
export function score(item: RecommendationCandidate, context: RecommendationContext = {}): number {
  const rating = item.rating == null ? 0 : Math.max(0, Math.min(5, item.rating)) / 5 * 60;
  const confidence = Math.min(Math.max(item.reviewCount, 0), 100) / 100 * 20;
  const place = item.sameCity ? 10 : item.sameCountry ? 5 : 0;
  const budget = context.budgetMinor && item.priceMinor != null
    ? Math.max(0, 10 - Math.abs(item.priceMinor - context.budgetMinor) / context.budgetMinor * 10)
    : 0;
  return rating + confidence + place + budget;
}
