import { DateTime } from 'luxon';
import { isValidIanaZone } from '../flights/airport-time';

export interface CancellationTierRule {
  /** Whole days before departure (>= 0) from which this tier applies. */
  daysBeforeDeparture: number;
  /** Share of the paid amount refunded, 0-100 inclusive (decimals allowed). */
  refundPercentage: number;
}

/**
 * The exact cancellation tiers a booking was made under (FLT-09). Taken with
 * `FlightCancellationPolicyService.snapshotForFlight()` when the user accepts the policy (PAY-02) and
 * stored on the booking, so later policy changes never affect existing bookings.
 */
export interface CancellationPolicySnapshot {
  airlineId: string;
  /** Policy version at capture time; 0 when the airline had no policy (every cancellation refunds 0%). */
  version: number;
  tiers: CancellationTierRule[];
  capturedAt: Date;
}

export interface CancellationRefundEvaluation {
  /** 0 when no tier applies or when cancelling at/after departure. */
  refundPercentage: number;
  /** Calendar days between the cancellation date and the departure date at the departure airport. */
  daysRemaining: number;
  appliedTier: CancellationTierRule | null;
  /** False at or after the departure instant; FLT-26 rejects such cancellations. */
  beforeDeparture: boolean;
}

/**
 * Pure refund-tier selection (FLT-09). Returns only the percentage; executing the refund is PAY-03's job.
 *
 * Days remaining = departure date minus cancellation date, both read as calendar dates in the departure
 * airport's IANA time zone (e.g. any time on 1 Dec for an 8 Dec departure = 7 days). Instants are always
 * compared in UTC; the zone is used only to find the calendar dates, so DST transitions cannot add or
 * remove a day. The tier with the highest threshold that does not exceed the days remaining applies;
 * if none does, or the cancellation is at or after departure, the refund is 0%.
 */
export function evaluateCancellationRefund(
  tiers: readonly CancellationTierRule[],
  departureUtc: Date,
  cancelledAt: Date,
  departureTimeZone: string,
): CancellationRefundEvaluation {
  if (!isValidIanaZone(departureTimeZone)) {
    throw new Error(`Invalid departure airport time zone: ${departureTimeZone}`);
  }
  const daysRemaining = calendarDaysBetween(cancelledAt, departureUtc, departureTimeZone);
  const beforeDeparture = cancelledAt.getTime() < departureUtc.getTime();
  if (!beforeDeparture) return { refundPercentage: 0, daysRemaining, appliedTier: null, beforeDeparture };

  const appliedTier = [...tiers]
    .sort((a, b) => b.daysBeforeDeparture - a.daysBeforeDeparture)
    .find((tier) => tier.daysBeforeDeparture <= daysRemaining) ?? null;
  return {
    refundPercentage: appliedTier?.refundPercentage ?? 0,
    daysRemaining,
    appliedTier: appliedTier ? { ...appliedTier } : null,
    beforeDeparture,
  };
}

/** Whole calendar days from `from`'s local date to `to`'s local date in `zone` (negative if `to` is earlier). */
export function calendarDaysBetween(from: Date, to: Date, zone: string): number {
  const localDate = (instant: Date) => DateTime.fromJSDate(instant, { zone }).toISODate()!;
  // Compare the local dates as UTC midnights so the result is exact regardless of DST day lengths.
  const fromDay = DateTime.fromISO(localDate(from), { zone: 'utc' });
  const toDay = DateTime.fromISO(localDate(to), { zone: 'utc' });
  return Math.round(toDay.diff(fromDay, 'days').days);
}

/** Tiers in the canonical stored order: ascending by threshold. */
export function sortTiers<T extends CancellationTierRule>(tiers: readonly T[]): T[] {
  return [...tiers].sort((a, b) => a.daysBeforeDeparture - b.daysBeforeDeparture);
}
