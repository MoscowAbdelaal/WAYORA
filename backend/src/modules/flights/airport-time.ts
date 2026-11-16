import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { DateTime, IANAZone } from 'luxon';

/**
 * The single place for airport-local time handling (GEN-06). Every flight date-time is stored and compared as a UTC
 * instant; airport time zones come only from the seeded Airports.csv `time_zone` (IANA) of the departure and arrival
 * airport, never from a fixed offset, the country or the server zone. Conversions happen at the API boundary:
 * - localTimeToUtc: airport-local `yyyy-MM-ddTHH:mm` input -> UTC (FLT-03/05; DST gaps and overlaps are rejected)
 * - toLocalIso / utcToLocalTime: UTC -> local time with offset / local wall time
 * - localDateToUtcRange: UTC bounds of a local calendar day (FLT-11/12 search)
 * - flightDurationMinutes / FLIGHT_DURATION_MS: arrival instant minus departure instant (FLT-15/17)
 * - isValidIanaZone: the one validator for seeded zones
 * - toFlightSchedule / requireFlightSchedule: the documented `schedule` object of every flight response
 */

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

/**
 * True for region-based IANA identifiers known to the runtime (e.g. `Africa/Cairo`, `America/Argentina/Salta`).
 * Rejects missing or empty values, unknown names, `UTC` and fixed offsets such as `+02:00`. Used by the seeder, the
 * startup check, every conversion and FLT-09 refunds.
 */
export function isValidIanaZone(timeZone: unknown): timeZone is string {
  return (
    typeof timeZone === 'string' &&
    /^[A-Za-z]+(?:\/[A-Za-z0-9_+-]+)+$/.test(timeZone) &&
    IANAZone.isValidZone(timeZone)
  );
}

const isIanaZone = isValidIanaZone;

export type LocalDayRange = { ok: true; start: Date; end: Date } | { ok: false; error: 'invalid-date' | 'invalid-zone' };

/**
 * UTC bounds `[start, end)` of an airport-local calendar day (`yyyy-MM-dd`), for querying UTC departure
 * instants by local date (FLT-11). Day length follows the zone, so daylight-saving days are 23 or 25 hours,
 * and a day whose midnight is skipped starts at its first existing local time.
 */
export function localDateToUtcRange(date: string, timeZone: string): LocalDayRange {
  if (!isIanaZone(timeZone)) return { ok: false, error: 'invalid-zone' };
  const day = DateTime.fromFormat(String(date), 'yyyy-MM-dd', { zone: timeZone });
  if (!day.isValid || day.toISODate() !== date) return { ok: false, error: 'invalid-date' };
  const start = day.startOf('day');
  return { ok: true, start: start.toJSDate(), end: start.plus({ days: 1 }).startOf('day').toJSDate() };
}

/** Today's calendar date (`yyyy-MM-dd`) at an airport. */
export function localToday(timeZone: string, now = new Date()): string {
  return DateTime.fromJSDate(now, { zone: timeZone }).toISODate()!;
}

/** The airport's UTC offset at that instant, e.g. `+02:00` (reflects daylight saving time). */
export function utcOffsetAt(utc: Date, timeZone: string): string {
  return DateTime.fromJSDate(utc, { zone: timeZone }).toFormat('ZZ');
}

/** UTC instant as ISO 8601 without milliseconds, e.g. `2030-12-01T12:30:00Z`. */
export function toUtcIso(utc: Date): string {
  return DateTime.fromJSDate(utc, { zone: 'utc' }).toISO({ suppressMilliseconds: true })!;
}

/**
 * Local date-time at the airport as ISO 8601 with the offset in effect at that instant (daylight saving included),
 * e.g. `2030-12-01T14:30:00+02:00`; null when the zone is not a valid IANA identifier.
 */
export function toLocalIso(utc: Date, timeZone: string): string | null {
  if (!isValidIanaZone(timeZone)) return null;
  return DateTime.fromJSDate(utc, { zone: timeZone }).toISO({ suppressMilliseconds: true });
}

/** Flight duration in whole minutes: arrival instant minus departure instant. Never uses local clock times. */
export function flightDurationMinutes(departureTime: Date, arrivalTime: Date): number {
  return Math.round((arrivalTime.getTime() - departureTime.getTime()) / 60_000);
}

/** The same duration (in milliseconds) as a MongoDB aggregation expression, for sorting by duration (FLT-15). */
export const FLIGHT_DURATION_MS = { $subtract: ['$arrivalTime', '$departureTime'] } as const;

export interface FlightTimePoint {
  /** UTC instant, ISO 8601, e.g. `2030-12-01T12:30:00Z`. */
  utc: string;
  /** Local date-time at this airport with its offset, e.g. `2030-12-01T14:30:00+02:00`; null if the zone is invalid. */
  local: string | null;
  /** The airport's IANA time zone from Airports.csv; null if it is missing or invalid. */
  timeZone: string | null;
}

export interface FlightSchedule {
  departure: FlightTimePoint;
  arrival: FlightTimePoint;
  durationMinutes: number;
}

export interface FlightTimes {
  departureTime: Date;
  arrivalTime: Date;
  departureAirport: string;
  arrivalAirport: string;
}

const logger = new Logger('AirportTime');

/**
 * The GEN-06 `schedule` object. Departure is local to the departure airport, arrival to the arrival airport, and the
 * duration follows the instants. For lists that mix flights: an airport whose zone is missing or invalid gets
 * `local` and `timeZone` null (never a guessed local time), and the problem is logged.
 */
export function toFlightSchedule(flight: FlightTimes, departureZone: string | null | undefined, arrivalZone: string | null | undefined): FlightSchedule {
  return {
    departure: timePoint(flight.departureTime, flight.departureAirport, departureZone),
    arrival: timePoint(flight.arrivalTime, flight.arrivalAirport, arrivalZone),
    durationMinutes: flightDurationMinutes(flight.departureTime, flight.arrivalTime),
  };
}

/** For single-flight responses: like toFlightSchedule, but a missing or invalid zone is a 503 (logged). */
export function requireFlightSchedule(flight: FlightTimes, departureZone: string | null | undefined, arrivalZone: string | null | undefined): FlightSchedule {
  assertAirportZones([
    [flight.departureAirport, departureZone],
    [flight.arrivalAirport, arrivalZone],
  ]);
  return toFlightSchedule(flight, departureZone, arrivalZone);
}

/** Throws 503 (and logs) when any airport's time zone is missing or not a valid IANA identifier. */
export function assertAirportZones(airports: [string, string | null | undefined][]): void {
  const invalid = airports.filter(([, zone]) => !isValidIanaZone(zone));
  if (invalid.length === 0) return;
  const codes = [...new Set(invalid.map(([code]) => code))];
  for (const [code, zone] of invalid) logInvalidZone(code, zone);
  throw new ServiceUnavailableException(
    `Airport time zone unavailable for ${codes.join(', ')}: the reference data has no valid IANA time zone`,
  );
}

/**
 * Human-readable time for notifications, e.g. `2030-12-01 14:30 CAI local time`. With an invalid zone it states the
 * UTC time explicitly (`2030-12-01 12:30 UTC`) instead of a wrong local time, and logs the problem.
 */
export function describeAirportTime(utc: Date, airport: string, timeZone: string | null | undefined): string {
  const { clock, label } = airportClock(utc, airport, timeZone);
  return `${clock} ${label}`;
}

/**
 * Clock text and its label for messages: `{ clock: '2030-12-01 14:30', label: 'CAI local time' }`, or the UTC clock
 * labelled `UTC` (and a log entry) when the airport's zone is missing or invalid.
 */
export function airportClock(utc: Date, airport: string, timeZone: string | null | undefined): { clock: string; label: string } {
  if (isValidIanaZone(timeZone)) return { clock: utcToLocalTime(utc, timeZone).replace('T', ' '), label: `${airport} local time` };
  logInvalidZone(airport, timeZone);
  return { clock: DateTime.fromJSDate(utc, { zone: 'utc' }).toFormat('yyyy-MM-dd HH:mm'), label: 'UTC' };
}

function timePoint(utc: Date, airport: string, timeZone: string | null | undefined): FlightTimePoint {
  if (!isValidIanaZone(timeZone)) {
    logInvalidZone(airport, timeZone);
    return { utc: toUtcIso(utc), local: null, timeZone: null };
  }
  return { utc: toUtcIso(utc), local: toLocalIso(utc, timeZone), timeZone };
}

function logInvalidZone(airport: string, timeZone: unknown): void {
  logger.error(`Airport ${airport} has no valid IANA time zone in the reference data (time_zone: ${JSON.stringify(timeZone ?? null)})`);
}
