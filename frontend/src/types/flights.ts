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

export interface CancellationPolicy {
  airlineId: string;
  configured: boolean;
  version: number;
  /** Sorted ascending by daysBeforeDeparture. */
  tiers: { daysBeforeDeparture: number; refundPercentage: number }[];
  updatedAt: string | null;
}
