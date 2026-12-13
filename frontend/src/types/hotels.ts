export interface HotelPhoto {
  assetId: string;
  url: string;
}

export interface HotelCancellationTier {
  daysBeforeCheckIn: number;
  refundPercentage: number;
}

export interface HotelReviewReply {
  text: string;
  createdAt: string;
}

export interface HotelReview {
  id: string;
  authorName?: string;
  rating: number;
  text: string;
  createdAt: string;
  reservationId?: string;
  hotelId?: string;
  updatedAt?: string;
  reply?: HotelReviewReply | null;
}

export interface HotelPublicReviewsPage {
  averageRating: number | null;
  reviewCount: number;
  items: HotelReview[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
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

/** One room free for every night of the requested stay (HTL-15). */
export interface StayRoomOffer {
  id: string;
  name: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
  currency: string;
  totalStayPrice: number;
}

export interface DatedStayRooms {
  checkIn: string;
  checkOut: string;
  nights: number;
  rooms: StayRoomOffer[];
}

export interface HotelSearchResult {
  id: string;
  name: string;
  address: string;
  city: { city_id: string; name: string };
  country: { code: string; name: string };
  description: string;
  photos: HotelPhoto[];
  starClassification: number;
  amenities: string[];
  availableRoomCount: number;
  nightlyPrice?: number;
  currency?: string | null;
  averageRating?: number | null;
  reviewCount?: number;
}

export interface HotelSearchResponse {
  items: HotelSearchResult[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  criteria: {
    city?: { city_id: string; name: string };
    country?: { code: string; name: string };
    checkIn: string;
    checkOut: string;
    guests: number;
    rooms: number;
  };
  filters: {
    minPrice: number | null;
    maxPrice: number | null;
    minRating: number | null;
    sort: 'price' | 'rating' | null;
    order: 'asc' | 'desc' | null;
  };
}

export interface ManagedHotelRoom {
  id: string;
  hotelId: string;
  name: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
  currency: string;
  status: string;
}

export interface RoomDatePeriod {
  startDate: string;
  endDate: string;
}

export interface RoomAvailabilityPlan {
  roomId: string;
  periods: RoomDatePeriod[];
  blockedPeriods: RoomDatePeriod[];
}

export interface RoomDateStatus {
  roomId: string;
  roomName: string;
  status: 'Available' | 'Booked' | 'Blocked';
  reservationReference?: string;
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
