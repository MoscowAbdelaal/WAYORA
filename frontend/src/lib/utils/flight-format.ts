/**
 * Display formatting for flight details. These only format values the backend already computed (local times,
 * duration, prices, policy tiers); nothing is converted between time zones or recalculated here.
 */

const LOCALE = 'en-GB';

/** `2026-12-05T12:00` (already airport-local) -> `Thu, 5 Dec 2026, 12:00`, without any time-zone shift. */
export function formatLocalDateTime(localTime: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(localTime);
  if (!match) return localTime;
  const [, year, month, day, hour, minute] = match.map(Number);
  // Built and formatted in UTC so the wall-clock values are shown exactly as given.
  const wallClock = new Date(Date.UTC(year, month - 1, day, hour, minute));
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(wallClock);
}

/** 315 -> `5h 15m`; 60 -> `1h`; 45 -> `45m`. */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** Minor units -> localized amount, using the currency's own number of decimals (e.g. 45050 EGP -> EGP 450.50). */
export function formatMinorUnits(amount: number, currency: string): string {
  const formatter = new Intl.NumberFormat(LOCALE, { style: 'currency', currency });
  const decimals = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(amount / 10 ** decimals);
}

/**
 * Readable FLT-09 tiers, highest threshold first. A tier applies from N days before departure (calendar days at
 * the departure airport); below the lowest tier the refund is 0%.
 */
export function describeCancellationTiers(tiers: { daysBeforeDeparture: number; refundPercentage: number }[]): string[] {
  if (tiers.length === 0) return [];
  const sorted = [...tiers].sort((a, b) => b.daysBeforeDeparture - a.daysBeforeDeparture);
  const lines = sorted.map(({ daysBeforeDeparture, refundPercentage }) =>
    `${daysBeforeDeparture} or more ${daysBeforeDeparture === 1 ? 'day' : 'days'} before departure: ${refundPercentage}% refund`);
  const lowest = sorted[sorted.length - 1].daysBeforeDeparture;
  if (lowest > 0) lines.push(`Less than ${lowest} ${lowest === 1 ? 'day' : 'days'} before departure: no refund`);
  return lines;
}
