import { DateTime, IANAZone } from 'luxon';

/** Airport-local date-time accepted by the API: no seconds, no UTC offset (e.g. `2026-12-01T14:30`). */
export const LOCAL_DATE_TIME_FORMAT = "yyyy-MM-dd'T'HH:mm";
export const LOCAL_DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export type LocalTimeError =
  | 'invalid-format'
  | 'invalid-date'
  | 'invalid-zone'
  | 'nonexistent'
  | 'ambiguous';

export type LocalTimeConversion =
  | { ok: true; utc: Date; localDate: string }
  | { ok: false; error: LocalTimeError };

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Converts an airport-local wall-clock time to a UTC instant using the airport's IANA time zone.
 *
 * Luxon silently shifts local times that fall in a daylight-saving gap and picks one offset for
 * repeated local times, so every candidate offset around the given wall time is checked explicitly:
 * no matching instant means the local time does not exist, two mean it is ambiguous. Both are
 * reported as errors instead of being guessed (FLT-03).
 */
export function localTimeToUtc(local: string, timeZone: string): LocalTimeConversion {
  if (typeof local !== 'string' || !LOCAL_DATE_TIME_PATTERN.test(local)) {
    return { ok: false, error: 'invalid-format' };
  }
  if (!isIanaZone(timeZone)) return { ok: false, error: 'invalid-zone' };

  // The round-trip check rejects values Luxon would normalize, such as T24:00 becoming the next day.
  const wallClock = DateTime.fromFormat(local, LOCAL_DATE_TIME_FORMAT, { zone: 'utc' });
  if (!wallClock.isValid || wallClock.toFormat(LOCAL_DATE_TIME_FORMAT) !== local) {
    return { ok: false, error: 'invalid-date' };
  }

  const zone = IANAZone.create(timeZone);
  const wallMs = wallClock.toMillis();
  const candidateOffsets = new Set([
    zone.offset(wallMs - DAY_MS),
    zone.offset(wallMs),
    zone.offset(wallMs + DAY_MS),
  ]);
  const instants = [...new Set(
    [...candidateOffsets]
      .map((offsetMinutes) => wallMs - offsetMinutes * 60_000)
      .filter((instant) => formatLocal(instant, timeZone) === local),
  )];

  if (instants.length === 0) return { ok: false, error: 'nonexistent' };
  if (instants.length > 1) return { ok: false, error: 'ambiguous' };
  return { ok: true, utc: new Date(instants[0]), localDate: local.slice(0, 10) };
}

/** Formats a UTC instant as the airport-local `yyyy-MM-ddTHH:mm` wall time. */
export function utcToLocalTime(utc: Date, timeZone: string): string {
  return formatLocal(utc.getTime(), timeZone);
}

function formatLocal(instant: number, timeZone: string): string {
  return DateTime.fromMillis(instant, { zone: timeZone }).toFormat(LOCAL_DATE_TIME_FORMAT);
}

/** Region-based IANA identifiers only; Luxon also accepts fixed offsets, which airports must not use. */
function isIanaZone(timeZone: string): boolean {
  return typeof timeZone === 'string' && timeZone.includes('/') && IANAZone.isValidZone(timeZone);
}
