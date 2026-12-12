import { apiClient } from './client';
import type { CancellationPolicy } from '../../types/flights';
import type {
  AirlineBaggagePolicy,
  CabinConfigurationInput,
  CreateFlightInput,
  CreatedFlight,
  FlightCancellationResult,
  ManagedCabin,
  ManagedFlight,
  ManagedFlightPage,
  ScheduleUpdateResult,
} from '../../types/flights';

/**
 * Airline moderator flight management. Every call runs in the browser with the httpOnly session cookie
 * (credentials: 'include', ACC-19); the airline is always derived by the backend from the moderator's assignment,
 * never sent, except the FLT-08/09 policy routes whose path names the airline and which the backend rejects for any
 * airline other than the caller's own.
 */
const noStore = { cache: 'no-store' } as RequestInit;

export function listMyFlights(page = 1): Promise<ManagedFlightPage> {
  return apiClient.get<ManagedFlightPage>('/flights/mine', page > 1 ? { page } : undefined, noStore);
}

export function getMyFlight(flightId: string): Promise<ManagedFlight> {
  return apiClient.get<ManagedFlight>(`/flights/mine/${encodeURIComponent(flightId)}`, undefined, noStore);
}

/** FLT-03. Times are airport-local `YYYY-MM-DDTHH:mm`; the backend converts them to UTC. */
export function createFlight(input: CreateFlightInput): Promise<CreatedFlight> {
  return apiClient.post<CreatedFlight>('/flights', input);
}

/** FLT-05. Only the times that changed are sent. */
export function updateFlightSchedule(flightId: string, input: { departureTime?: string; arrivalTime?: string; departureAirport?: string; arrivalAirport?: string }): Promise<ScheduleUpdateResult> {
  return apiClient.patch<ScheduleUpdateResult>(`/flights/${encodeURIComponent(flightId)}`, input);
}

/** FLT-04. */
export function addCabins(flightId: string, cabins: CabinConfigurationInput[]): Promise<{ flightId: string; cabins: unknown[] }> {
  return apiClient.post(`/flights/${encodeURIComponent(flightId)}/cabins`, { cabins });
}

/** FLT-05: seat count and/or price of one cabin. */
export function updateCabin(flightId: string, cabinId: string, input: { totalSeats?: number; price?: number }): Promise<{ flightId: string; cabin: ManagedCabin }> {
  return apiClient.patch(`/flights/${encodeURIComponent(flightId)}/cabins/${encodeURIComponent(cabinId)}`, input);
}

/** FLT-08 cabin override. */
export function setCabinBaggageOverride(flightId: string, cabinId: string, input: { extraBagPrice: number; maxExtraBagsPerPassenger: number }): Promise<unknown> {
  return apiClient.put(`/flights/${encodeURIComponent(flightId)}/cabins/${encodeURIComponent(cabinId)}/baggage-policy`, input);
}

export function clearCabinBaggageOverride(flightId: string, cabinId: string): Promise<unknown> {
  return apiClient.delete(`/flights/${encodeURIComponent(flightId)}/cabins/${encodeURIComponent(cabinId)}/baggage-policy`);
}

/** FLT-06. The backend requires the explicit confirmation flag. */
export function cancelFlight(flightId: string): Promise<FlightCancellationResult> {
  return apiClient.post<FlightCancellationResult>(`/flights/${encodeURIComponent(flightId)}/cancel`, { confirmCancellation: true });
}

/** FLT-09 (GET is public). */
export function getCancellationPolicy(airlineId: string): Promise<CancellationPolicy> {
  return apiClient.get<CancellationPolicy>(`/airlines/${encodeURIComponent(airlineId)}/cancellation-policy`, undefined, noStore);
}

export function saveCancellationPolicy(airlineId: string, tiers: { daysBeforeDeparture: number; refundPercentage: number }[]): Promise<CancellationPolicy> {
  return apiClient.put<CancellationPolicy>(`/airlines/${encodeURIComponent(airlineId)}/cancellation-policy`, { tiers });
}

/** FLT-08 airline default (GET is public). */
export function getAirlineBaggagePolicy(airlineId: string): Promise<AirlineBaggagePolicy> {
  return apiClient.get<AirlineBaggagePolicy>(`/airlines/${encodeURIComponent(airlineId)}/baggage-policy`, undefined, noStore);
}

export function saveAirlineBaggagePolicy(airlineId: string, input: { extraBagPrice: number; maxExtraBagsPerPassenger: number }): Promise<AirlineBaggagePolicy> {
  return apiClient.put<AirlineBaggagePolicy>(`/airlines/${encodeURIComponent(airlineId)}/baggage-policy`, input);
}
