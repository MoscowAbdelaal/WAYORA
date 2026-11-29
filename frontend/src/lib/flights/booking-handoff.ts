import type { TripType } from '../../types/flights';

/**
 * Hand-off from flight search (#236) to the booking flow (#238). The booking flow owns everything after this
 * point (passengers, baggage, holds, payment); this module only describes what the traveler selected.
 *
 * Contract (proposed to the #238 owner, kept in this one place so a change is a one-line edit):
 *   /flight-bookings/new?tripType=one-way|round-trip&flightId=&cabinId=[&returnFlightId=&returnCabinId=]
 *     &passengers=&departureAirport=&arrivalAirport=&departureDate=[&returnDate=]
 * Ids are the backend's flightId/cabinId values, i.e. the CreateFlightBookingDto fields; the rest is search
 * context for display and for returning to the results. The booking API revalidates everything (GEN-13).
 */
export const FLIGHT_BOOKING_START_PATH = '/flight-bookings/new';

export interface FlightSelection {
  tripType: TripType;
  flightId: string;
  cabinId: string;
  returnFlightId?: string;
  returnCabinId?: string;
  passengers: number;
  departureAirport: string;
  arrivalAirport: string;
  departureDate: string;
  returnDate?: string;
}

export function flightBookingHref(selection: FlightSelection): string {
  const params = new URLSearchParams();
  params.set('tripType', selection.tripType);
  params.set('flightId', selection.flightId);
  params.set('cabinId', selection.cabinId);
  if (selection.tripType === 'round-trip') {
    if (selection.returnFlightId) params.set('returnFlightId', selection.returnFlightId);
    if (selection.returnCabinId) params.set('returnCabinId', selection.returnCabinId);
  }
  params.set('passengers', String(selection.passengers));
  params.set('departureAirport', selection.departureAirport);
  params.set('arrivalAirport', selection.arrivalAirport);
  params.set('departureDate', selection.departureDate);
  if (selection.tripType === 'round-trip' && selection.returnDate) params.set('returnDate', selection.returnDate);
  return `${FLIGHT_BOOKING_START_PATH}?${params.toString()}`;
}

/** ACC-10: a guest is sent to login and returned to the same selection afterwards. */
export function loginRedirectHref(returnTo: string): string {
  return `/login?returnTo=${encodeURIComponent(returnTo)}`;
}
