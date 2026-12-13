import type { Airport } from '../../types/flights';

/**
 * Display formatting and currency-unit conversion for flight search and detail views. Time and duration values
 * come from the backend; price input conversion keeps API minor units exact.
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
  const decimals = currencyFractionDigits(currency);
  const formatter = new Intl.NumberFormat(LOCALE, { style: 'currency', currency });
  return formatter.format(amount / 10 ** decimals);
}

/** Number of minor-unit digits defined for an ISO currency (EGP=2, JPY=0, KWD=3). */
export function currencyFractionDigits(currency: string): number {
  return new Intl.NumberFormat(LOCALE, { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
}

/** Major-unit input -> API minor units, without floating-point rounding. Returns null for invalid precision/range. */
export function majorToMinorUnits(amount: string, currency: string): string | null {
  const value = amount.trim();
  if (!/^\d+(?:\.\d*)?$/.test(value)) return null;
  const decimals = currencyFractionDigits(currency);
  const [whole, fraction = ''] = value.split('.');
  if (fraction.length > decimals) return null;
  const scale = BigInt(10) ** BigInt(decimals);
  const minor = BigInt(whole) * scale + BigInt((fraction.padEnd(decimals, '0') || '0'));
  return minor <= BigInt(Number.MAX_SAFE_INTEGER) ? minor.toString() : null;
}

/** API minor units -> a compact, ungrouped major-unit value for a numeric input. */
export function minorToMajorInput(amount: string, currency: string): string {
  if (!/^\d+$/.test(amount)) return '';
  const decimals = currencyFractionDigits(currency);
  if (decimals === 0) return BigInt(amount).toString();
  const scale = BigInt(10) ** BigInt(decimals);
  const minor = BigInt(amount);
  const whole = minor / scale;
  const fraction = (minor % scale).toString().padStart(decimals, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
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

const LOCAL_WALL_CLOCK = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;

/** `2030-12-05T12:00` or `2030-12-05T12:00:00+02:00` -> `12:00` (the airport's wall clock, unshifted). */
export function formatClock(local: string): string {
  const match = LOCAL_WALL_CLOCK.exec(local);
  return match ? `${match[4]}:${match[5]}` : local;
}

/** Airport-local date-time -> `Thu, 5 Dec 2030`, without any time-zone shift. */
export function formatLocalDate(local: string): string {
  const match = LOCAL_WALL_CLOCK.exec(local);
  if (!match) return local;
  const [, year, month, day] = match.map(Number);
  return new Intl.DateTimeFormat(LOCALE, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(Date.UTC(year, month - 1, day)));
}

/** `YYYY-MM-DD` calendar date -> `Thu, 5 Dec 2030`. */
export function formatCalendarDate(date: string): string {
  return formatLocalDate(`${date}T00:00`);
}

/**
 * Calendar days between the local departure date and the local arrival date, both as given by the API
 * (GEN-06 next-day indicator: +1 when the flight lands on the next local day, -1 across the date line westbound).
 */
export function localDayOffset(departureLocal: string, arrivalLocal: string): number {
  const departure = LOCAL_WALL_CLOCK.exec(departureLocal);
  const arrival = LOCAL_WALL_CLOCK.exec(arrivalLocal);
  if (!departure || !arrival) return 0;
  const day = (match: RegExpExecArray) => Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Math.round((day(arrival) - day(departure)) / 86_400_000);
}

/** `+1 day`, `+2 days`, `-1 day`; empty for the same local day. */
export function describeDayOffset(offset: number): string {
  if (offset === 0) return '';
  const sign = offset > 0 ? '+' : '−';
  const days = Math.abs(offset);
  return `${sign}${days} ${days === 1 ? 'day' : 'days'}`;
}

/** The UTC offset at the end of an ISO local date-time (`...+02:00` -> `+02:00`, `...Z` -> `+00:00`). */
export function utcOffsetOf(localIso: string | null): string | null {
  if (!localIso) return null;
  if (localIso.endsWith('Z')) return '+00:00';
  const match = /([+-]\d{2}:\d{2})$/.exec(localIso);
  return match ? match[1] : null;
}

/** Format a UTC instant in the departure or arrival airport's configured IANA zone. */
export function formatAirportLocalTime(
  instant: string,
  airportCode: string,
  timeZones: Readonly<Record<string, string>>,
): string {
  const timeZone = timeZones[airportCode.toUpperCase()];
  if (!timeZone || !Number.isFinite(Date.parse(instant))) {
    return `Local time unavailable (${airportCode})`;
  }
  try {
    const formatted = new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
      timeZoneName: 'short',
    }).format(new Date(instant));
    return `${formatted} (${timeZone}) · ${airportCode} local time`;
  } catch {
    return `Local time unavailable (${airportCode})`;
  }
}
export function airportTimeZoneMap(airports: readonly Airport[]): Record<string, string> {
  return Object.fromEntries(
    airports.map(({ iata_code, time_zone }) => [iata_code.toUpperCase(), time_zone]),
  );
}
