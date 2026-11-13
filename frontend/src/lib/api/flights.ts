import { apiClient } from './client';
import type { ApiError } from '../../types/api';
import type { FlightDetails } from '../../types/flights';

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
