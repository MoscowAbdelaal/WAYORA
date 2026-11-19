import type { HotelDetails } from '../../types/hotels';

export function hotelDetailsFixture(overrides: Partial<HotelDetails> = {}): HotelDetails {
  return {
    id: '6712f8a64ed426807929a321',
    name: 'Nile View Hotel',
    address: '12 Corniche El Nil',
    city: { city_id: 'cairo', name: 'Cairo' },
    country: { code: 'EG', name: 'Egypt' },
    description: 'A riverside hotel near downtown Cairo.',
    photos: [{ assetId: 'photo-1', url: 'https://cdn.example.com/nile.png' }],
    starClassification: 4,
    amenities: ['Wi-Fi', 'Pool'],
    checkInTime: '15:00',
    checkOutTime: '11:00',
    cancellationPolicy: {
      configured: true,
      tiers: [
        { daysBeforeCheckIn: 7, refundPercentage: 50 },
        { daysBeforeCheckIn: 0, refundPercentage: 0 },
      ],
    },
    averageRating: 4.5,
    reviewCount: 2,
    reviews: [
      { id: 'review-2', rating: 5, text: 'Excellent location', createdAt: '2026-11-02T10:00:00.000Z' },
      { id: 'review-1', rating: 4, text: 'Comfortable rooms', createdAt: '2026-11-01T10:00:00.000Z' },
    ],
    roomAvailability: { status: 'dates-required' },
    ...overrides,
  };
}
