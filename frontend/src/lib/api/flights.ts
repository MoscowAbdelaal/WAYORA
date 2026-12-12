import { apiClient } from './client';
import type { ApiError } from '../../types/api';
import type {
  Airport,
  FlightDetails,
  FlightSearchQuery,
  FlightSearchResponse,
  FlightSeatMap,
  RoundTripSearchResponse,
} from '../../types/flights';

/** Route of the flight details page, for links from search results (FLT-11/17). */
export function flightDetailsPath(flightId: string): string {
  return `/flights/${encodeURIComponent(flightId)}`;
}

export type FlightDetailsResult = { status: 'found'; flight: FlightDetails } | { status: 'not-found' };

/**
 * Loads a public flight (GET /api/flights/:id). Never cached: prices and remaining seats change constantly.
 * The backend answers 404 for unknown, malformed and hidden flights alike; any other failure is thrown so the
 * route's error boundary can show it.
 */
export async function getFlightDetails(flightId: string): Promise<FlightDetailsResult> {
  try {
    const flight = await apiClient.get<FlightDetails>(`/flights/${encodeURIComponent(flightId)}`, undefined, { cache: 'no-store' });
    return { status: 'found', flight };
  } catch (error) {
    if ((error as ApiError).statusCode === 404) return { status: 'not-found' };
    throw error;
  }
}

/** Current public seat availability for a flight (FLT-28); selection rechecks availability at save time. */
export function getFlightSeatMap(flightId: string, signal?: AbortSignal): Promise<FlightSeatMap> {
  return apiClient.get<FlightSeatMap>(
    `/flights/${encodeURIComponent(flightId)}/seats`,
    undefined,
    { cache: 'no-store', ...(signal ? { signal } : {}) },
  );
}

/** Seeded airports, sorted by IATA code (GET /api/airports, FLT-02). Reference data: cached for an hour. */
export async function listAirports(): Promise<Airport[]> {
  const response = await apiClient.get<{ airports: Airport[] }>('/airports', undefined, { next: { revalidate: 3600 } } as RequestInit);
  return response.airports;
}

/**
 * GET /api/flights/search (FLT-11/12/15). Never cached: seats and prices change with every booking. Only the
 * parameters the traveler set are sent; the page size is the backend default of 10 (GEN-05).
 */
export async function searchFlights(query: FlightSearchQuery): Promise<FlightSearchResponse> {
  const params: Record<string, string | number> = {};
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== '') params[key] = value;
  });
  return apiClient.get<FlightSearchResponse>('/flights/search', params, { cache: 'no-store' });
}

export function isRoundTripResponse(response: FlightSearchResponse): response is RoundTripSearchResponse {
  return 'tripType' in response && response.tripType === 'round-trip';
}
