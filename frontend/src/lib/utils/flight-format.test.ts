import { describe, expect, it } from 'vitest';
import { airportTimeZoneMap, describeCancellationTiers, formatAirportLocalTime, formatDuration, formatLocalDateTime, formatMinorUnits, majorToMinorUnits, minorToMajorInput } from './flight-format';
import type { Airport } from '../../types/flights';

describe('flight formatting', () => {
  it('formats UTC instants in the appropriate airport zone and handles missing zone data explicitly', () => {
    const timeZones = airportTimeZoneMap([
      { iata_code: 'CAI', time_zone: 'Africa/Cairo' } as Airport,
      { iata_code: 'LHR', time_zone: 'Europe/London' } as Airport,
    ]);
    expect(formatAirportLocalTime('2027-12-05T09:00:00.000Z', 'CAI', timeZones)).toMatch(/11:00 EET \(Africa\/Cairo\).*CAI local time/);
    expect(formatAirportLocalTime('2027-07-15T09:00:00.000Z', 'CAI', timeZones)).toMatch(/12:00 EEST \(Africa\/Cairo\).*CAI local time/);
    expect(formatAirportLocalTime('2027-12-05T13:00:00.000Z', 'LHR', timeZones)).toMatch(/13:00 GMT \(Europe\/London\).*LHR local time/);
    expect(formatAirportLocalTime('2027-12-05T09:00:00.000Z', 'JFK', timeZones)).toBe('Local time unavailable (JFK)');
  });
  it('shows airport-local wall-clock times exactly as given (no time-zone shift)', () => {
    expect(formatLocalDateTime('2030-12-05T00:30')).toBe('Thu, 5 Dec 2030, 00:30');
    expect(formatLocalDateTime('2030-07-15T23:59')).toBe('Mon, 15 Jul 2030, 23:59');
    expect(formatLocalDateTime('not a time')).toBe('not a time');
  });

  it.each([[315, '5h 15m'], [60, '1h'], [45, '45m'], [750, '12h 30m']])('formats %i minutes as %s', (minutes, text) => {
    expect(formatDuration(minutes)).toBe(text);
  });

  it("formats minor units using the currency's decimals", () => {
    // Intl separates the currency code with a non-breaking space.
    const plain = (text: string) => text.replace(/\u00a0/g, ' ');
    expect(plain(formatMinorUnits(45050, 'EGP'))).toBe('EGP 450.50');
    expect(plain(formatMinorUnits(1500, 'JPY'))).toBe('JP¥1,500');
  });

  it("converts between user currency amounts and API minor units using each currency's precision", () => {
    expect(majorToMinorUnits('150', 'EGP')).toBe('15000');
    expect(majorToMinorUnits('150.25', 'EGP')).toBe('15025');
    expect(minorToMajorInput('15000', 'EGP')).toBe('150');
    expect(minorToMajorInput('15025', 'EGP')).toBe('150.25');
    expect(majorToMinorUnits('150', 'JPY')).toBe('150');
    expect(minorToMajorInput('150', 'JPY')).toBe('150');
    expect(majorToMinorUnits('1.234', 'KWD')).toBe('1234');
    expect(majorToMinorUnits('1.2345', 'KWD')).toBeNull();
    expect(majorToMinorUnits('1.001', 'EGP')).toBeNull();
  });

  it('describes cancellation tiers from the highest threshold down, with the no-refund window', () => {
    expect(describeCancellationTiers([{ daysBeforeDeparture: 7, refundPercentage: 50 }, { daysBeforeDeparture: 30, refundPercentage: 100 }])).toEqual([
      '30 or more days before departure: 100% refund',
      '7 or more days before departure: 50% refund',
      'Less than 7 days before departure: no refund',
    ]);
    expect(describeCancellationTiers([{ daysBeforeDeparture: 0, refundPercentage: 12.5 }, { daysBeforeDeparture: 1, refundPercentage: 25 }])).toEqual([
      '1 or more day before departure: 25% refund',
      '0 or more days before departure: 12.5% refund',
    ]);
    expect(describeCancellationTiers([])).toEqual([]);
  });
});

describe('search result time helpers (GEN-06)', () => {
  it('shows the airport wall clock and date exactly as the API sent them', async () => {
    const { formatClock, formatLocalDate, formatCalendarDate } = await import('./flight-format');
    expect(formatClock('2030-12-05T22:30')).toBe('22:30');
    expect(formatClock('2030-12-05T22:30:00+02:00')).toBe('22:30');
    expect(formatLocalDate('2030-12-06T01:45')).toBe('Fri, 6 Dec 2030');
    expect(formatCalendarDate('2030-12-05')).toBe('Thu, 5 Dec 2030');
  });

  it('computes the next-day indicator from the two local dates', async () => {
    const { localDayOffset, describeDayOffset } = await import('./flight-format');
    expect(localDayOffset('2030-12-05T22:30', '2030-12-06T01:45')).toBe(1);
    expect(localDayOffset('2030-12-05T10:00', '2030-12-05T15:15')).toBe(0);
    expect(localDayOffset('2030-12-31T23:00', '2031-01-02T06:00')).toBe(2);
    expect(localDayOffset('2030-12-06T01:00', '2030-12-05T22:00')).toBe(-1);
    expect(describeDayOffset(1)).toBe('+1 day');
    expect(describeDayOffset(2)).toBe('+2 days');
    expect(describeDayOffset(-1)).toBe('−1 day');
    expect(describeDayOffset(0)).toBe('');
  });

  it('reads the UTC offset from the local ISO value', async () => {
    const { utcOffsetOf } = await import('./flight-format');
    expect(utcOffsetOf('2030-12-05T12:00:00+02:00')).toBe('+02:00');
    expect(utcOffsetOf('2030-12-05T18:30:00-05:00')).toBe('-05:00');
    expect(utcOffsetOf('2030-12-05T12:00:00Z')).toBe('+00:00');
    expect(utcOffsetOf(null)).toBeNull();
  });
});
