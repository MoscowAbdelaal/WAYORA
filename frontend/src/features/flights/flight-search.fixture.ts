import type { Airport, FlightSearchResult, OneWaySearchResponse, RoundTripSearchResponse } from '../../types/flights';

/** Test data shaped exactly like the backend responses (GET /api/airports, GET /api/flights/search). */
export const airportsFixture: Airport[] = [
  { iata_code: 'CAI', name: 'Cairo International Airport', city_id: 'cairo', country_code: 'EG', time_zone: 'Africa/Cairo', city: { city_id: 'cairo', name: 'Cairo' }, country: { code: 'EG', name: 'Egypt' } },
  { iata_code: 'JFK', name: 'John F. Kennedy International Airport', city_id: 'new-york', country_code: 'US', time_zone: 'America/New_York', city: { city_id: 'new-york', name: 'New York' }, country: { code: 'US', name: 'United States' } },
  { iata_code: 'LHR', name: 'Heathrow Airport', city_id: 'london', country_code: 'GB', time_zone: 'Europe/London', city: { city_id: 'london', name: 'London' }, country: { code: 'GB', name: 'United Kingdom' } },
];

export function searchResultFixture(overrides: Partial<FlightSearchResult> = {}): FlightSearchResult {
  return {
    flightId: 'f-out-1',
    flightNumber: 'MS777',
    airline: { id: 'a1', name: 'EgyptAir', code: 'MS', logoUrl: 'https://cdn.example.com/ms.png' },
    departureAirport: 'CAI',
    arrivalAirport: 'LHR',
    departureTime: '2030-12-05T10:00:00.000Z',
    arrivalTime: '2030-12-05T15:15:00.000Z',
    departureLocalTime: '2030-12-05T12:00',
    arrivalLocalTime: '2030-12-05T15:15',
    schedule: {
      departure: { utc: '2030-12-05T10:00:00Z', local: '2030-12-05T12:00:00+02:00', timeZone: 'Africa/Cairo' },
      arrival: { utc: '2030-12-05T15:15:00Z', local: '2030-12-05T15:15:00+00:00', timeZone: 'Europe/London' },
      durationMinutes: 315,
    },
    cabins: [
      { cabinId: 'c-eco', type: 'Economy', price: 45050, currency: 'EGP', availableSeats: 7, freeBaggageAllowance: 1, maxBaggageWeightKg: 23 },
      { cabinId: 'c-bus', type: 'Business', price: 120000, currency: 'EGP', availableSeats: 1, freeBaggageAllowance: 2, maxBaggageWeightKg: 32 },
    ],
    ...overrides,
  };
}

/** A red-eye that lands on the next local day (GEN-06 next-day indicator). */
export const overnightFixture = searchResultFixture({
  flightId: 'f-out-2',
  flightNumber: 'MS985',
  departureTime: '2030-12-05T20:30:00.000Z',
  arrivalTime: '2030-12-06T01:45:00.000Z',
  departureLocalTime: '2030-12-05T22:30',
  arrivalLocalTime: '2030-12-06T01:45',
  schedule: {
    departure: { utc: '2030-12-05T20:30:00Z', local: '2030-12-05T22:30:00+02:00', timeZone: 'Africa/Cairo' },
    arrival: { utc: '2030-12-06T01:45:00Z', local: '2030-12-06T01:45:00+00:00', timeZone: 'Europe/London' },
    durationMinutes: 315,
  },
});

export function oneWayResponseFixture(overrides: Partial<OneWaySearchResponse> = {}): OneWaySearchResponse {
  return {
    items: [searchResultFixture(), overnightFixture],
    currency: 'EGP',
    total: 12,
    page: 1,
    limit: 10,
    totalPages: 2,
    criteria: { departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: 2 },
    filters: { minPrice: null, maxPrice: null, sort: null, order: null, cabinType: null },
    ...overrides,
  };
}

/** Return flights LHR -> CAI on 2030-12-05: one departs before MS777 lands (15:15Z), one after. */
export const earlyReturnFixture = searchResultFixture({
  flightId: 'f-ret-early',
  flightNumber: 'MS778',
  departureAirport: 'LHR',
  arrivalAirport: 'CAI',
  departureTime: '2030-12-05T14:00:00.000Z',
  arrivalTime: '2030-12-05T19:00:00.000Z',
  departureLocalTime: '2030-12-05T14:00',
  arrivalLocalTime: '2030-12-05T21:00',
  schedule: {
    departure: { utc: '2030-12-05T14:00:00Z', local: '2030-12-05T14:00:00+00:00', timeZone: 'Europe/London' },
    arrival: { utc: '2030-12-05T19:00:00Z', local: '2030-12-05T21:00:00+02:00', timeZone: 'Africa/Cairo' },
    durationMinutes: 300,
  },
  cabins: [{ cabinId: 'r-eco', type: 'Economy', price: 40000, currency: 'EGP', availableSeats: 9, freeBaggageAllowance: 1, maxBaggageWeightKg: 23 }],
});

export const lateReturnFixture = searchResultFixture({
  flightId: 'f-ret-late',
  flightNumber: 'MS780',
  departureAirport: 'LHR',
  arrivalAirport: 'CAI',
  departureTime: '2030-12-05T18:00:00.000Z',
  arrivalTime: '2030-12-05T23:00:00.000Z',
  departureLocalTime: '2030-12-05T18:00',
  arrivalLocalTime: '2030-12-06T01:00',
  schedule: {
    departure: { utc: '2030-12-05T18:00:00Z', local: '2030-12-05T18:00:00+00:00', timeZone: 'Europe/London' },
    arrival: { utc: '2030-12-05T23:00:00Z', local: '2030-12-06T01:00:00+02:00', timeZone: 'Africa/Cairo' },
    durationMinutes: 300,
  },
  cabins: [{ cabinId: 'r-eco2', type: 'Economy', price: 41000, currency: 'EGP', availableSeats: 9, freeBaggageAllowance: 1, maxBaggageWeightKg: 23 }],
});

export function roundTripResponseFixture(overrides: Partial<RoundTripSearchResponse> = {}): RoundTripSearchResponse {
  return {
    tripType: 'round-trip',
    currency: 'EGP',
    criteria: { departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', returnDate: '2030-12-05', passengers: 2 },
    filters: { minPrice: null, maxPrice: null, sort: null, order: null, cabinType: null },
    compatibility: {
      rule: 'return-departs-after-outbound-arrives',
      description: 'A return option can be combined with an outbound option only if the return departureTime is later than the outbound arrivalTime (both UTC).',
    },
    outbound: { items: [searchResultFixture()], currency: 'EGP', total: 11, page: 1, limit: 10, totalPages: 2 },
    return: { items: [earlyReturnFixture, lateReturnFixture], currency: 'EGP', total: 2, page: 1, limit: 10, totalPages: 1 },
    ...overrides,
  };
}
