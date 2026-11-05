import { localTimeToUtc, utcToLocalTime } from './airport-time';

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
