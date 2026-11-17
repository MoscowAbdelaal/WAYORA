import { Logger, ServiceUnavailableException } from '@nestjs/common';
import {
  FLIGHT_DURATION_MS,
  airportClock,
  describeAirportTime,
  flightDurationMinutes,
  isValidIanaZone,
  localDateToUtcRange,
  localTimeToUtc,
  localToday,
  requireFlightSchedule,
  toFlightSchedule,
  toLocalIso,
  toUtcIso,
  utcToLocalTime,
} from './airport-time';

function utc(local: string, zone: string): string {
  const result = localTimeToUtc(local, zone);
  if (!result.ok) throw new Error(`expected ${local} in ${zone} to convert, got ${result.error}`);
  return result.utc.toISOString();
}

describe('airport-local time conversion (FLT-03)', () => {
  it.each([
    ['Africa/Cairo', '2030-01-15T14:30', '2030-01-15T12:30:00.000Z'], // UTC+2
    ['Asia/Dubai', '2030-01-15T14:30', '2030-01-15T10:30:00.000Z'], // UTC+4
    ['Asia/Tokyo', '2030-01-15T08:00', '2030-01-14T23:00:00.000Z'], // UTC+9, previous UTC day
    ['America/New_York', '2030-01-15T20:00', '2030-01-16T01:00:00.000Z'], // UTC-5, next UTC day
    ['Europe/London', '2030-01-15T14:30', '2030-01-15T14:30:00.000Z'], // GMT
  ])('converts %s local %s to %s', (zone, local, expected) => {
    expect(utc(local, zone)).toBe(expected);
  });

  it.each([
    ['Europe/London', '2030-01-15T12:00', '2030-01-15T12:00:00.000Z', '2030-07-15T12:00', '2030-07-15T11:00:00.000Z'],
    ['Europe/Paris', '2030-01-15T12:00', '2030-01-15T11:00:00.000Z', '2030-07-15T12:00', '2030-07-15T10:00:00.000Z'],
    ['America/New_York', '2030-01-15T12:00', '2030-01-15T17:00:00.000Z', '2030-07-15T12:00', '2030-07-15T16:00:00.000Z'],
  ])('applies standard and daylight-saving offsets in %s', (zone, winterLocal, winterUtc, summerLocal, summerUtc) => {
    expect(utc(winterLocal, zone)).toBe(winterUtc);
    expect(utc(summerLocal, zone)).toBe(summerUtc);
  });

  it.each([
    // Times immediately around each 2030 transition convert with the correct offset.
    ['Europe/London', '2030-03-31T00:59', '2030-03-31T00:59:00.000Z'],
    ['Europe/London', '2030-03-31T02:00', '2030-03-31T01:00:00.000Z'],
    ['America/New_York', '2030-03-10T01:59', '2030-03-10T06:59:00.000Z'],
    ['America/New_York', '2030-03-10T03:00', '2030-03-10T07:00:00.000Z'],
    ['Europe/Berlin', '2030-10-27T01:59', '2030-10-26T23:59:00.000Z'],
    ['Europe/Berlin', '2030-10-27T03:00', '2030-10-27T02:00:00.000Z'],
  ])('converts %s %s next to a DST transition', (zone, local, expected) => {
    expect(utc(local, zone)).toBe(expected);
  });

  it.each([
    ['Europe/London', '2030-03-31T01:30'],
    ['Europe/Paris', '2030-03-31T02:00'],
    ['Europe/Berlin', '2030-03-31T02:59'],
    ['America/New_York', '2030-03-10T02:30'],
  ])('rejects %s %s, which does not exist (spring-forward gap)', (zone, local) => {
    expect(localTimeToUtc(local, zone)).toEqual({ ok: false, error: 'nonexistent' });
  });

  it.each([
    ['Europe/London', '2030-10-27T01:30'],
    ['Europe/Paris', '2030-10-27T02:00'],
    ['Europe/Berlin', '2030-10-27T02:59'],
    ['America/New_York', '2030-11-03T01:15'],
  ])('rejects %s %s, which occurs twice (fall-back overlap)', (zone, local) => {
    expect(localTimeToUtc(local, zone)).toEqual({ ok: false, error: 'ambiguous' });
  });

  it('never shifts a gap time silently, unlike a naive Luxon parse', async () => {
    const { DateTime } = await import('luxon');
    const naive = DateTime.fromISO('2030-03-31T01:30', { zone: 'Europe/London' });
    expect(naive.toFormat("yyyy-MM-dd'T'HH:mm")).toBe('2030-03-31T02:30');
    expect(localTimeToUtc('2030-03-31T01:30', 'Europe/London').ok).toBe(false);
  });

  it.each([
    '2030-01-15 14:30',
    '2030-01-15T14:30:00',
    '2030-01-15T14:30Z',
    '2030-01-15T14:30+02:00',
    '2030-1-15T14:30',
    '15/01/2030 14:30',
    '',
  ])('rejects the non-local format %p', (local) => {
    expect(localTimeToUtc(local, 'Africa/Cairo')).toEqual({ ok: false, error: 'invalid-format' });
  });

  it.each(['2030-02-30T10:00', '2030-13-01T10:00', '2030-01-15T24:00', '2030-01-15T12:60'])(
    'rejects the impossible calendar value %s',
    (local) => {
      expect(localTimeToUtc(local, 'Africa/Cairo')).toEqual({ ok: false, error: 'invalid-date' });
    },
  );

  it.each(['', 'Mars/Olympus', '+02:00', 'UTC+2', 'utc'])('rejects the invalid airport time zone %p', (zone) => {
    expect(localTimeToUtc('2030-01-15T10:00', zone)).toEqual({ ok: false, error: 'invalid-zone' });
  });

  it('reports the local calendar date at the airport, not the UTC date', () => {
    expect(localTimeToUtc('2030-01-15T08:00', 'Asia/Tokyo')).toMatchObject({ ok: true, localDate: '2030-01-15' });
    expect(localTimeToUtc('2030-01-15T20:00', 'America/New_York')).toMatchObject({ ok: true, localDate: '2030-01-15' });
  });

  it('round-trips UTC instants back to the airport-local wall time', () => {
    for (const [local, zone] of [
      ['2030-01-15T08:00', 'Asia/Tokyo'],
      ['2030-07-15T12:00', 'Europe/Paris'],
      ['2030-11-03T03:00', 'America/New_York'],
    ]) {
      const result = localTimeToUtc(local, zone);
      expect(result.ok && utcToLocalTime(result.utc, zone)).toBe(local);
    }
  });
});

describe('airport-local calendar day to UTC range (FLT-11)', () => {
  function range(date: string, zone: string): [string, string] {
    const result = localDateToUtcRange(date, zone);
    if (!result.ok) throw new Error(`expected ${date} in ${zone} to convert, got ${result.error}`);
    return [result.start.toISOString(), result.end.toISOString()];
  }

  it.each([
    ['Asia/Tokyo', '2030-12-02', '2030-12-01T15:00:00.000Z', '2030-12-02T15:00:00.000Z'], // starts on the previous UTC day
    ['America/New_York', '2030-12-02', '2030-12-02T05:00:00.000Z', '2030-12-03T05:00:00.000Z'], // ends on the next UTC day
    ['Europe/London', '2030-12-02', '2030-12-02T00:00:00.000Z', '2030-12-03T00:00:00.000Z'],
  ])('converts %s %s to [%s, %s)', (zone, date, start, end) => {
    expect(range(date, zone)).toEqual([start, end]);
  });

  it('uses 23- and 25-hour days on daylight-saving transitions', () => {
    expect(range('2030-03-10', 'America/New_York')).toEqual(['2030-03-10T05:00:00.000Z', '2030-03-11T04:00:00.000Z']);
    expect(range('2030-11-03', 'America/New_York')).toEqual(['2030-11-03T04:00:00.000Z', '2030-11-04T05:00:00.000Z']);
  });

  it('rejects impossible calendar dates and non-IANA zones', () => {
    expect(localDateToUtcRange('2030-02-30', 'Africa/Cairo')).toEqual({ ok: false, error: 'invalid-date' });
    expect(localDateToUtcRange('2030-13-01', 'Africa/Cairo')).toEqual({ ok: false, error: 'invalid-date' });
    expect(localDateToUtcRange('2030-12-01', '+02:00')).toEqual({ ok: false, error: 'invalid-zone' });
  });

  it("reports today's date at the airport, not in UTC", () => {
    const now = new Date('2030-12-01T20:00:00.000Z');
    expect(localToday('Asia/Tokyo', now)).toBe('2030-12-02');
    expect(localToday('America/New_York', now)).toBe('2030-12-01');
  });
});

describe('shared airport-local time logic (GEN-06)', () => {
  const at = (iso: string) => new Date(iso);
  const hours = (range: ReturnType<typeof localDateToUtcRange>) =>
    range.ok ? (range.end.getTime() - range.start.getTime()) / 3_600_000 : NaN;
  let logError: jest.SpyInstance;

  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    logError.mockRestore();
  });

  describe('isValidIanaZone', () => {
    it.each(['Africa/Cairo', 'Europe/Berlin', 'America/New_York', 'Asia/Kolkata', 'America/Argentina/Salta'])('accepts %s', (zone) => {
      expect(isValidIanaZone(zone)).toBe(true);
    });

    it.each([[''], ['   '], [null], [undefined], ['UTC'], ['+02:00'], ['GMT+2'], ['Mars/Phobos'], ['africa cairo'], [42]])(
      'rejects %p',
      (zone) => {
        expect(isValidIanaZone(zone)).toBe(false);
      },
    );
  });

  describe('conversion in both directions', () => {
    it.each([
      ['Africa/Cairo', '2030-12-01T14:30', '2030-12-01T12:30:00.000Z', '2030-12-01T14:30:00+02:00'],
      ['Europe/Berlin', '2030-01-15T09:00', '2030-01-15T08:00:00.000Z', '2030-01-15T09:00:00+01:00'],
      ['Europe/Berlin', '2030-07-15T09:00', '2030-07-15T07:00:00.000Z', '2030-07-15T09:00:00+02:00'],
      ['America/New_York', '2030-01-15T09:00', '2030-01-15T14:00:00.000Z', '2030-01-15T09:00:00-05:00'],
      ['America/New_York', '2030-07-15T09:00', '2030-07-15T13:00:00.000Z', '2030-07-15T09:00:00-04:00'],
      ['Asia/Kolkata', '2030-12-01T09:15', '2030-12-01T03:45:00.000Z', '2030-12-01T09:15:00+05:30'],
    ])('%s: local %s <-> %s (%s)', (zone, local, instant, localIso) => {
      const converted = localTimeToUtc(local, zone);
      expect(converted.ok && converted.utc.toISOString()).toBe(instant);
      expect(utcToLocalTime(at(instant), zone)).toBe(local);
      expect(toLocalIso(at(instant), zone)).toBe(localIso);
    });

    it('formats UTC instants without milliseconds and with Z', () => {
      expect(toUtcIso(at('2030-12-01T12:30:00.000Z'))).toBe('2030-12-01T12:30:00Z');
    });

    it('returns null instead of a guessed local time for an invalid zone', () => {
      expect(toLocalIso(at('2030-12-01T12:30:00Z'), 'Not/AZone')).toBeNull();
      expect(toLocalIso(at('2030-12-01T12:30:00Z'), '')).toBeNull();
    });
  });

  describe('daylight-saving transitions', () => {
    // Europe/Berlin: 2030-03-31 02:00 CET -> 03:00 CEST (01:00Z); 2030-10-27 03:00 CEST -> 02:00 CET (01:00Z).
    it.each([
      ['before spring-forward', '2030-03-31T00:59:00Z', '2030-03-31T01:59:00+01:00'],
      ['after spring-forward', '2030-03-31T01:00:00Z', '2030-03-31T03:00:00+02:00'],
      ['before fall-back', '2030-10-27T00:59:00Z', '2030-10-27T02:59:00+02:00'],
      ['after fall-back', '2030-10-27T01:00:00Z', '2030-10-27T02:00:00+01:00'],
    ])('Europe/Berlin %s: %s is %s', (_case, instant, local) => {
      expect(toLocalIso(at(instant), 'Europe/Berlin')).toBe(local);
    });

    // America/New_York: 2030-03-10 02:00 EST -> 03:00 EDT (07:00Z); 2030-11-03 02:00 EDT -> 01:00 EST (06:00Z).
    it.each([
      ['before spring-forward', '2030-03-10T06:59:00Z', '2030-03-10T01:59:00-05:00'],
      ['after spring-forward', '2030-03-10T07:00:00Z', '2030-03-10T03:00:00-04:00'],
      ['before fall-back', '2030-11-03T05:59:00Z', '2030-11-03T01:59:00-04:00'],
      ['after fall-back', '2030-11-03T06:00:00Z', '2030-11-03T01:00:00-05:00'],
    ])('America/New_York %s: %s is %s', (_case, instant, local) => {
      expect(toLocalIso(at(instant), 'America/New_York')).toBe(local);
    });

    it.each([
      ['Europe/Berlin', '2030-03-31T02:30', 'nonexistent'],
      ['Europe/Berlin', '2030-10-27T02:30', 'ambiguous'],
      ['America/New_York', '2030-03-10T02:30', 'nonexistent'],
      ['America/New_York', '2030-11-03T01:30', 'ambiguous'],
    ])('rejects %s local %s as %s (FLT-03 rule, also used by FLT-05)', (zone, local, error) => {
      expect(localTimeToUtc(local, zone)).toEqual({ ok: false, error });
    });

    it('gives 23- and 25-hour local days in UTC, and 24 hours elsewhere', () => {
      expect(hours(localDateToUtcRange('2030-03-31', 'Europe/Berlin'))).toBe(23);
      expect(hours(localDateToUtcRange('2030-10-27', 'Europe/Berlin'))).toBe(25);
      expect(hours(localDateToUtcRange('2030-03-10', 'America/New_York'))).toBe(23);
      expect(hours(localDateToUtcRange('2030-11-03', 'America/New_York'))).toBe(25);
      expect(localDateToUtcRange('2030-12-01', 'Asia/Kolkata')).toEqual({
        ok: true, start: at('2030-11-30T18:30:00Z'), end: at('2030-12-01T18:30:00Z'),
      });
    });

    it('keeps durations on the instants across a transition', () => {
      // 01:30 CET -> 04:30 CEST on the clock in Berlin is only 2 hours.
      expect(flightDurationMinutes(at('2030-03-31T00:30:00Z'), at('2030-03-31T02:30:00Z'))).toBe(120);
    });

    it('rejects invalid or empty zones for day ranges', () => {
      expect(localDateToUtcRange('2030-12-01', '')).toEqual({ ok: false, error: 'invalid-zone' });
      expect(localDateToUtcRange('2030-12-01', 'UTC')).toEqual({ ok: false, error: 'invalid-zone' });
    });
  });

  describe('flight schedule', () => {
    const flight = (departure: string, arrival: string, from = 'CAI', to = 'LHR') => ({
      departureTime: at(departure), arrivalTime: at(arrival), departureAirport: from, arrivalAirport: to,
    });

    it('uses the departure zone for departure and the arrival zone for arrival', () => {
      expect(toFlightSchedule(flight('2030-12-01T12:30:00Z', '2030-12-01T18:45:00Z'), 'Africa/Cairo', 'Europe/London')).toEqual({
        departure: { utc: '2030-12-01T12:30:00Z', local: '2030-12-01T14:30:00+02:00', timeZone: 'Africa/Cairo' },
        arrival: { utc: '2030-12-01T18:45:00Z', local: '2030-12-01T18:45:00+00:00', timeZone: 'Europe/London' },
        durationMinutes: 375,
      });
    });

    it('keeps a positive duration when the local arrival clock is earlier than the departure clock', () => {
      // HND 18:00 -> JFK 17:00 the same day.
      const schedule = toFlightSchedule(flight('2030-12-05T09:00:00Z', '2030-12-05T22:00:00Z', 'HND', 'JFK'), 'Asia/Tokyo', 'America/New_York');
      expect(schedule.departure.local).toBe('2030-12-05T18:00:00+09:00');
      expect(schedule.arrival.local).toBe('2030-12-05T17:00:00-05:00');
      expect(schedule.durationMinutes).toBe(780);
    });

    it('returns null local fields and logs when one zone is invalid, keeping the UTC instants', () => {
      const schedule = toFlightSchedule(flight('2030-12-01T12:30:00Z', '2030-12-01T18:45:00Z'), 'Africa/Cairo', 'Bad/Zone');
      expect(schedule.arrival).toEqual({ utc: '2030-12-01T18:45:00Z', local: null, timeZone: null });
      expect(schedule.departure.local).toBe('2030-12-01T14:30:00+02:00');
      expect(logError).toHaveBeenCalledWith(expect.stringContaining('Airport LHR has no valid IANA time zone'));
    });

    it('throws 503 for single-flight responses when a zone is missing or invalid', () => {
      expect(() => requireFlightSchedule(flight('2030-12-01T12:30:00Z', '2030-12-01T18:45:00Z'), null, 'Europe/London'))
        .toThrow(ServiceUnavailableException);
      expect(() => requireFlightSchedule(flight('2030-12-01T12:30:00Z', '2030-12-01T18:45:00Z'), 'Africa/Cairo', ''))
        .toThrow('Airport time zone unavailable for LHR');
    });

    it('describes times in messages locally, or in labelled UTC when the zone is invalid', () => {
      expect(describeAirportTime(at('2030-12-01T12:30:00Z'), 'CAI', 'Africa/Cairo')).toBe('2030-12-01 14:30 CAI local time');
      expect(describeAirportTime(at('2030-12-01T12:30:00Z'), 'CAI', undefined)).toBe('2030-12-01 12:30 UTC');
      expect(airportClock(at('2030-12-01T12:30:00Z'), 'CAI', 'Nope')).toEqual({ clock: '2030-12-01 12:30', label: 'UTC' });
    });

    it('exposes the same duration as a database expression for sorting', () => {
      expect(FLIGHT_DURATION_MS).toEqual({ $subtract: ['$arrivalTime', '$departureTime'] });
    });
  });
});
