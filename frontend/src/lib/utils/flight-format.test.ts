import { describe, expect, it } from 'vitest';
import { describeCancellationTiers, formatDuration, formatLocalDateTime, formatMinorUnits } from './flight-format';

describe('flight formatting', () => {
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
