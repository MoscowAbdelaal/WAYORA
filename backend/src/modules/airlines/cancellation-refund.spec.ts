import { calendarDaysBetween, evaluateCancellationRefund, sortTiers } from './cancellation-refund';

const tiers = [
  { daysBeforeDeparture: 30, refundPercentage: 100 },
  { daysBeforeDeparture: 14, refundPercentage: 50 },
  { daysBeforeDeparture: 7, refundPercentage: 25 },
];
const CAIRO = 'Africa/Cairo';
/** Departure 2030-12-31 12:00 Cairo time (10:00Z). */
const departure = new Date('2030-12-31T10:00:00Z');
const daysBefore = (days: number) => new Date(departure.getTime() - days * 24 * 60 * 60 * 1000);

describe('evaluateCancellationRefund (FLT-09)', () => {
  it.each([
    [40, 30, 100],
    [30, 30, 100],
    [20, 14, 50],
    [14, 14, 50],
    [10, 7, 25],
    [7, 7, 25],
  ])('with %i days remaining selects the %i-day tier (%i%)', (days, threshold, percentage) => {
    expect(evaluateCancellationRefund(tiers, departure, daysBefore(days), CAIRO)).toEqual({
      refundPercentage: percentage,
      daysRemaining: days,
      appliedTier: { daysBeforeDeparture: threshold, refundPercentage: percentage },
      beforeDeparture: true,
    });
  });

  it('returns 0% when no tier applies (3 days remaining)', () => {
    expect(evaluateCancellationRefund(tiers, departure, daysBefore(3), CAIRO))
      .toEqual({ refundPercentage: 0, daysRemaining: 3, appliedTier: null, beforeDeparture: true });
  });

  it('returns 0% for an empty policy', () => {
    expect(evaluateCancellationRefund([], departure, daysBefore(60), CAIRO))
      .toMatchObject({ refundPercentage: 0, appliedTier: null, beforeDeparture: true });
  });

  it('applies a 0-day threshold on the day of departure, before the departure time', () => {
    const sameDayTiers = [...tiers, { daysBeforeDeparture: 0, refundPercentage: 10 }];
    const morningOfDeparture = new Date('2030-12-31T06:00:00Z'); // 08:00 Cairo, flight at 12:00
    expect(evaluateCancellationRefund(sameDayTiers, departure, morningOfDeparture, CAIRO))
      .toMatchObject({ daysRemaining: 0, refundPercentage: 10, appliedTier: { daysBeforeDeparture: 0 } });
  });

  it('selects correctly when tiers are given out of order', () => {
    const shuffled = [tiers[2], tiers[0], tiers[1]];
    expect(evaluateCancellationRefund(shuffled, departure, daysBefore(20), CAIRO).appliedTier)
      .toEqual({ daysBeforeDeparture: 14, refundPercentage: 50 });
  });

  it('returns 0% with beforeDeparture false at and after the departure instant', () => {
    const allDay = [{ daysBeforeDeparture: 0, refundPercentage: 100 }];
    expect(evaluateCancellationRefund(allDay, departure, departure, CAIRO))
      .toEqual({ refundPercentage: 0, daysRemaining: 0, appliedTier: null, beforeDeparture: false });
    expect(evaluateCancellationRefund(allDay, departure, new Date(departure.getTime() + 60_000), CAIRO))
      .toMatchObject({ refundPercentage: 0, beforeDeparture: false });
  });

  it('supports decimal refund percentages', () => {
    expect(evaluateCancellationRefund([{ daysBeforeDeparture: 1, refundPercentage: 12.5 }], departure, daysBefore(2), CAIRO).refundPercentage)
      .toBe(12.5);
  });

  describe('days remaining are calendar days at the departure airport', () => {
    it('counts calendar dates, not 24-hour periods', () => {
      // 23:59 Cairo on 24 Dec -> 12:00 Cairo on 31 Dec: 6 days 12 hours, but 7 calendar days.
      const lateEvening = new Date('2030-12-24T21:59:00Z');
      expect(evaluateCancellationRefund(tiers, departure, lateEvening, CAIRO)).toMatchObject({ daysRemaining: 7, refundPercentage: 25 });
      // 00:01 Cairo on 25 Dec: 6 calendar days.
      const justAfterMidnight = new Date('2030-12-24T22:01:00Z');
      expect(evaluateCancellationRefund(tiers, departure, justAfterMidnight, CAIRO)).toMatchObject({ daysRemaining: 6, refundPercentage: 0 });
    });

    it("uses the departure airport's zone even when the UTC date differs (Tokyo)", () => {
      // Departs HND 2030-01-10 01:00 Tokyo (2030-01-09 16:00Z); cancel at 2030-01-02 14:30Z = 23:30 Tokyo on 2 Jan.
      const hnd = new Date('2030-01-09T16:00:00Z');
      const cancel = new Date('2030-01-02T14:30:00Z');
      expect(calendarDaysBetween(cancel, hnd, 'Asia/Tokyo')).toBe(8); // 2 Jan -> 10 Jan in Tokyo
      expect(calendarDaysBetween(cancel, hnd, 'UTC')).toBe(7); // the UTC dates would say 7
      expect(evaluateCancellationRefund(tiers, hnd, cancel, 'Asia/Tokyo')).toMatchObject({ daysRemaining: 8, refundPercentage: 25 });
    });

    it('is not shifted by a daylight-saving transition (London, spring forward on 2030-03-31)', () => {
      // Departs LHR 2030-04-07 10:00 BST (09:00Z); cancel 2030-03-24 10:00 GMT (10:00Z). 14 calendar days,
      // although only 13 days 23 hours elapse because the clocks go forward in between.
      const lhr = new Date('2030-04-07T09:00:00Z');
      const cancel = new Date('2030-03-24T10:00:00Z');
      expect(evaluateCancellationRefund(tiers, lhr, cancel, 'Europe/London')).toMatchObject({ daysRemaining: 14, refundPercentage: 50 });
      // New York, fall back on 2030-11-03: 7 calendar days across a 25-hour day.
      const jfk = new Date('2030-11-07T14:00:00Z'); // 09:00 EST on 7 Nov
      const jfkCancel = new Date('2030-10-31T13:00:00Z'); // 09:00 EDT on 31 Oct
      expect(evaluateCancellationRefund(tiers, jfk, jfkCancel, 'America/New_York')).toMatchObject({ daysRemaining: 7, refundPercentage: 25 });
    });
  });

  it('rejects an invalid time zone', () => {
    expect(() => evaluateCancellationRefund(tiers, departure, daysBefore(1), '+02:00')).toThrow('Invalid departure airport time zone');
  });

  it('sorts tiers ascending by threshold without mutating the input', () => {
    const shuffled = [tiers[0], tiers[2], tiers[1]];
    expect(sortTiers(shuffled).map((tier) => tier.daysBeforeDeparture)).toEqual([7, 14, 30]);
    expect(shuffled.map((tier) => tier.daysBeforeDeparture)).toEqual([30, 7, 14]);
  });
});
