/** Response of GET /api/flights/:id (FLT-17). Mirrors backend FlightDetailsResponseDto. */
export interface FlightDetails {
  flightId: string;
  flightNumber: string;
  airline: { id: string; name: string; code: string; logoUrl: string };
  departure: FlightEndpoint;
  arrival: FlightEndpoint;
  /** Arrival minus departure in UTC, computed by the backend. */
  durationMinutes: number;
  cabins: FlightCabin[];
  cancellationPolicy: CancellationPolicy;
}

export interface FlightEndpoint {
  airport: {
    iataCode: string;
    name: string;
    city: { id: string; name: string };
    country: { code: string; name: string };
  };
  /** UTC instant (ISO 8601). */
  time: string;
  /** Wall-clock time at the airport, `YYYY-MM-DDTHH:mm`, already converted by the backend. */
  localTime: string;
  /** IANA time zone, e.g. `Africa/Cairo`. */
  timeZone: string;
  /** UTC offset at that instant, e.g. `+02:00`. */
  utcOffset: string;
}

export interface FlightCabin {
  cabinId: string;
  type: 'Economy' | 'Premium Economy' | 'Business' | 'First';
  /** Minor units of `currency` (e.g. 45050 = 450.50). */
  price: number;
  currency: string;
  availableSeats: number;
  soldOut: boolean;
  /** Free checked bags per passenger. */
  freeBaggageAllowance: number;
  maxBaggageWeightKg: number;
}

export interface FlightSeatMap {
  flightId: string;
  cabins: Array<{
    cabinId: string;
    type: CabinType;
    seatLetters: string[];
    rows: number;
    seats: Array<{ seatId: string; row: number; letter: string; available: boolean }>;
  }>;
}

export interface CancellationPolicy {
  airlineId: string;
  configured: boolean;
  version: number;
  /** Sorted ascending by daysBeforeDeparture. */
  tiers: { daysBeforeDeparture: number; refundPercentage: number }[];
  updatedAt: string | null;
}

export type CabinType = FlightCabin['type'];
export const CABIN_TYPES: CabinType[] = ['Economy', 'Premium Economy', 'Business', 'First'];
export type FlightStatus = 'Scheduled' | 'Cancelled' | 'Departed';
export type FlightSortField = 'price' | 'duration' | 'departureTime';
export type SortOrder = 'asc' | 'desc';
export type TripType = 'one-way' | 'round-trip';

/** One entry of GET /api/airports (FLT-02). Mirrors backend AirportDto. */
export interface Airport {
  iata_code: string;
  name: string;
  city_id: string;
  country_code: string;
  /** IANA time zone, e.g. `Africa/Cairo`. */
  time_zone: string;
  city: { city_id: string; name: string };
  country: { code: string; name: string };
}

/** GEN-06 time point. `local` is airport-local ISO 8601 with its offset; null only in lists with a broken zone. */
export interface FlightTimePoint {
  utc: string;
  local: string | null;
  timeZone: string | null;
}

export interface FlightSchedule {
  departure: FlightTimePoint;
  arrival: FlightTimePoint;
  durationMinutes: number;
}

/** A cabin of a search result (FLT-11). Prices are per passenger, in minor units. */
export interface FlightSearchCabin {
  cabinId: string;
  type: CabinType;
  price: number;
  currency: string;
  availableSeats: number;
  freeBaggageAllowance: number;
  maxBaggageWeightKg: number;
}

/** One flight of GET /api/flights/search. Mirrors backend FlightSearchResultDto. */
export interface FlightSearchResult {
  flightId: string;
  flightNumber: string;
  airline: { id: string; name: string; code: string; logoUrl: string };
  departureAirport: string;
  arrivalAirport: string;
  /** UTC instants. */
  departureTime: string;
  arrivalTime: string;
  /** Airport-local wall clock `YYYY-MM-DDTHH:mm`, converted by the backend. */
  departureLocalTime: string;
  arrivalLocalTime: string;
  schedule: FlightSchedule;
  cabins: FlightSearchCabin[];
}

export interface FlightSearchPage {
  /** Configured platform currency; available even when items is empty. */
  currency: string;
  items: FlightSearchResult[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Applied refinements echoed by the backend (FLT-12(c), FLT-15). */
export interface FlightSearchFilters {
  minPrice: number | null;
  maxPrice: number | null;
  sort: FlightSortField | null;
  order: SortOrder | null;
  cabinType: CabinType | null;
}

export interface OneWaySearchResponse extends FlightSearchPage {
  criteria: { departureAirport: string; arrivalAirport: string; departureDate: string; passengers: number };
  filters: FlightSearchFilters;
}

export interface RoundTripSearchResponse {
  tripType: 'round-trip';
  /** Configured platform currency; available even when both segments are empty. */
  currency: string;
  criteria: { departureAirport: string; arrivalAirport: string; departureDate: string; returnDate: string; passengers: number };
  filters: FlightSearchFilters;
  /** The pairing rule: a return can be combined with an outbound only if it departs after the outbound arrives (UTC). */
  compatibility: { rule: string; description: string };
  outbound: FlightSearchPage;
  return: FlightSearchPage;
}

export type FlightSearchResponse = OneWaySearchResponse | RoundTripSearchResponse;

/** Query sent to GET /api/flights/search; names match the backend exactly. */
export interface FlightSearchQuery {
  tripType: TripType;
  departureAirport: string;
  arrivalAirport: string;
  departureDate: string;
  returnDate?: string;
  passengers: number;
  cabinType?: CabinType;
  minPrice?: number;
  maxPrice?: number;
  sort?: FlightSortField;
  order?: SortOrder;
  page?: number;
  returnPage?: number;
}

/* ---------- Airline moderator flight management (GET /api/flights/mine and the write endpoints) ---------- */

export type ExtraBaggageSource = 'cabin' | 'airline' | 'none';

export interface ManagedCabin {
  id: string;
  type: CabinType;
  totalSeats: number;
  bookedSeats: number;
  /** Unexpired holds only. */
  heldSeats: number;
  seatsRemaining: number;
  price: number;
  currency: string;
  freeBaggageAllowance: number;
  maxBaggageWeightKg: number;
  extraBaggage: { source: ExtraBaggageSource; extraBagPrice: number | null; currency: string | null; maxExtraBagsPerPassenger: number };
}

export interface ManagedFlight {
  id: string;
  flightNumber: string;
  airlineId: string;
  departureAirport: string;
  arrivalAirport: string;
  schedule: FlightSchedule;
  status: FlightStatus;
  cancelledAt: string | null;
  cabins: ManagedCabin[];
}

export interface ManagedFlightPage {
  items: ManagedFlight[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** POST /api/flights and PATCH /api/flights/:id: times are airport-local `YYYY-MM-DDTHH:mm`. */
export interface CreateFlightInput {
  flightNumber: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: string;
  arrivalTime: string;
}

/** Response of POST /api/flights (FlightResponseDto). */
export interface CreatedFlight {
  id: string;
  flightNumber: string;
  airlineId: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: string;
  arrivalTime: string;
  departureLocalTime: string;
  arrivalLocalTime: string;
  schedule: FlightSchedule;
  status: FlightStatus;
}

export interface ScheduleUpdateResult {
  flight: CreatedFlight;
  notifications: { sent: number; failed: number; skippedReason?: string };
}

export interface CabinConfigurationInput {
  type: CabinType;
  totalSeats: number;
  price: number;
  freeBaggageAllowance: number;
  maxBaggageWeightKg: number;
}

export interface FlightCancellationResult {
  flight: CreatedFlight;
  cancelledAt: string;
  cancelledBookings: number;
  refundsRequested: number;
  releasedHolds: number;
  notifications: { sent: number; failed: number; skippedReason?: string };
}

export interface AirlineBaggagePolicy {
  airlineId: string;
  configured: boolean;
  extraBagPrice: number | null;
  currency: string | null;
  maxExtraBagsPerPassenger: number | null;
}
