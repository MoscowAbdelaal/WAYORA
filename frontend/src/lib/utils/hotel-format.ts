import type { HotelCancellationTier, HotelDetails } from '../../types/hotels';

export function describeCancellationTiers(tiers: HotelCancellationTier[]): string[] {
  return [...tiers]
    .sort((left, right) => right.daysBeforeCheckIn - left.daysBeforeCheckIn)
    .map((tier) => {
      const refund = tier.refundPercentage === 0 ? 'no refund' : `${tier.refundPercentage}% refund`;
      if (tier.daysBeforeCheckIn <= 0) return `Any time before check-in: ${refund}`;
      const days = tier.daysBeforeCheckIn === 1 ? '1 day' : `${tier.daysBeforeCheckIn} days`;
      return `${days} or more before check-in: ${refund}`;
    });
}

export function formatRating(hotel: Pick<HotelDetails, 'averageRating' | 'reviewCount'>): string {
  if (hotel.averageRating === null || hotel.reviewCount === 0) return 'No reviews yet';
  const reviews = hotel.reviewCount === 1 ? 'review' : 'reviews';
  return `${hotel.averageRating} out of 5 from ${hotel.reviewCount} ${reviews}`;
}

export function formatStayDate(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}
