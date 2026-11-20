export interface HotelCancellationTierRule {
  /** Whole days before check-in (>= 0) from which this tier applies. */
  daysBeforeCheckIn: number;
  /** Share of the paid amount refunded, 0–100 inclusive. */
  refundPercentage: number;
}

export interface HotelCancellationRefund {
  /** 0 when no tier applies. */
  refundPercentage: number;
  daysRemaining: number;
  appliedTier: HotelCancellationTierRule | null;
}

/**
 * Selects the hotel cancellation tier (HTL-10). Returns only the percentage.
 * Stripe refunds belong to PAY-03. The reservation workflow supplies `daysRemaining`;
 * this function does not read a clock or a time zone.
 *
 * The tier with the highest `daysBeforeCheckIn` that does not exceed `daysRemaining` applies.
 * If none does, the refund is 0%.
 */
export function evaluateHotelCancellationRefund(
  tiers: readonly HotelCancellationTierRule[],
  daysRemaining: number,
): HotelCancellationRefund {
  const appliedTier = [...tiers]
    .filter((tier) => tier.daysBeforeCheckIn <= daysRemaining)
    .sort((left, right) => right.daysBeforeCheckIn - left.daysBeforeCheckIn)[0] ?? null;
  return {
    refundPercentage: appliedTier?.refundPercentage ?? 0,
    daysRemaining,
    appliedTier: appliedTier ? { ...appliedTier } : null,
  };
}

/** Canonical stored order: ascending by days before check-in. */
export function sortHotelCancellationTiers<T extends HotelCancellationTierRule>(tiers: readonly T[]): T[] {
  return [...tiers].sort((left, right) => left.daysBeforeCheckIn - right.daysBeforeCheckIn);
}
