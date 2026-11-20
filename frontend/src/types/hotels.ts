export interface HotelPhoto {
  assetId: string;
  url: string;
}

export interface HotelCancellationTier {
  daysBeforeCheckIn: number;
  refundPercentage: number;
}

export interface HotelReview {
  id: string;
  rating: number;
  text: string;
  createdAt: string;
}

export interface AvailableHotelRoom {
  id: string;
  name: string;
  type?: string;
  beds?: number;
  maxOccupancy?: number;
  price?: number;
  currency?: string;
}

export interface RoomAvailability {
  status: 'dates-required' | 'unavailable' | 'ready';
  checkIn?: string;
  checkOut?: string;
  rooms?: AvailableHotelRoom[];
}

/** Public hotel details from GET /api/hotels/:id (HTL-02). */
export interface HotelDetails {
  id: string;
  name: string;
  address: string;
  city: { city_id: string; name: string };
  country: { code: string; name: string };
  description: string;
  photos: HotelPhoto[];
  starClassification: number;
  amenities: string[];
  checkInTime: string | null;
  checkOutTime: string | null;
  cancellationPolicy: {
    configured: boolean;
    tiers: HotelCancellationTier[];
  };
  averageRating: number | null;
  reviewCount: number;
  reviews: HotelReview[];
  roomAvailability: RoomAvailability;
}
