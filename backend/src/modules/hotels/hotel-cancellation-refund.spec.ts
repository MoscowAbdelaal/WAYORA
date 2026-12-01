import { evaluateHotelCancellationRefund, sortHotelCancellationTiers } from './hotel-cancellation-refund';

const tiers = [
  { daysBeforeCheckIn: 14, refundPercentage: 50 },
  { daysBeforeCheckIn: 3, refundPercentage: 0 },
  { daysBeforeCheckIn: 7, refundPercentage: 25 },
];

describe('evaluateHotelCancellationRefund', () => {
  it('selects the highest threshold that does not exceed the days remaining', () => {
    expect(evaluateHotelCancellationRefund(tiers, 14)).toEqual({
      refundPercentage: 50,
      daysRemaining: 14,
      appliedTier: { daysBeforeCheckIn: 14, refundPercentage: 50 },
    });
    expect(evaluateHotelCancellationRefund(tiers, 13).appliedTier).toEqual({ daysBeforeCheckIn: 7, refundPercentage: 25 });
    expect(evaluateHotelCancellationRefund(tiers, 7).refundPercentage).toBe(25);
    expect(evaluateHotelCancellationRefund(tiers, 6).appliedTier).toEqual({ daysBeforeCheckIn: 3, refundPercentage: 0 });
    expect(evaluateHotelCancellationRefund(tiers, 30).refundPercentage).toBe(50);
  });

  it('returns 0% when no tier applies, including an empty policy and a same-day stay without a zero-day tier', () => {
    expect(evaluateHotelCancellationRefund(tiers, 2)).toEqual({
      refundPercentage: 0,
      daysRemaining: 2,
      appliedTier: null,
    });
    expect(evaluateHotelCancellationRefund([], 30)).toEqual({
      refundPercentage: 0,
      daysRemaining: 30,
      appliedTier: null,
    });
    expect(evaluateHotelCancellationRefund(tiers, 0)).toMatchObject({ refundPercentage: 0, appliedTier: null });
    expect(evaluateHotelCancellationRefund(tiers, -1)).toMatchObject({ refundPercentage: 0, appliedTier: null });
  });

  it('accepts the 0 and 100 percentage boundaries and a zero-day threshold', () => {
    const boundaries = [
      { daysBeforeCheckIn: 0, refundPercentage: 0 },
      { daysBeforeCheckIn: 1, refundPercentage: 100 },
    ];
    expect(evaluateHotelCancellationRefund(boundaries, 0)).toMatchObject({
      refundPercentage: 0,
      appliedTier: { daysBeforeCheckIn: 0, refundPercentage: 0 },
    });
    expect(evaluateHotelCancellationRefund(boundaries, 1).refundPercentage).toBe(100);
    expect(evaluateHotelCancellationRefund([{ daysBeforeCheckIn: 2, refundPercentage: 12.5 }], 2).refundPercentage).toBe(12.5);
  });

  it('sorts a copy by threshold and leaves the input order unchanged', () => {
    const original = [...tiers];
    expect(sortHotelCancellationTiers(tiers).map((tier) => tier.daysBeforeCheckIn)).toEqual([3, 7, 14]);
    expect(tiers).toEqual(original);
  });
});
