import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { BookSelectionButton } from '../../../features/flights/book-selection-button';
import { FlightDetailsView } from '../../../features/flights/flight-details-view';
import { getFlightDetails } from '../../../lib/api/flights';
import { flightBookingHref } from '../../../lib/flights/booking-handoff';
import { flightSearchHref, parseFlightSearch } from '../../../lib/flights/search-query';

export const metadata: Metadata = {
  title: 'Flight details | WAYORA',
  description: 'Airports, local departure and arrival times, cabins, baggage and the cancellation policy of a scheduled flight.',
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Flight details (FLT-17). Dynamic server rendering: prices and remaining seats change with every booking, so
 * the page is rendered per request (connection() + a no-store fetch) and never served from a cache. It is a
 * Server Component; only the cabin select button is interactive. loading.tsx, error.tsx and not-found.tsx cover
 * the other states.
 *
 * When opened from search results the address carries the search, so "Back to results" restores it exactly
 * (GEN-14), and for a one-way search each cabin can be selected for booking (FLT-11).
 */
export default async function FlightDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const { id } = await params;
  const raw = (await searchParams) ?? {};
  const context = parseFlightSearch(Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, first(value)])));
  const result = await getFlightDetails(id);
  if (result.status === 'not-found') notFound();

  const query = context.ready ? context.query : undefined;
  const oneWay = query && query.tripType === 'one-way' && query.departureAirport === result.flight.departure.airport.iataCode;
  return (
    <FlightDetailsView
      flight={result.flight}
      back={query ? { href: flightSearchHref(context.values), label: 'Back to results' } : undefined}
      cabinAction={
        oneWay
          ? (cabin) => (
              <BookSelectionButton
                label="Select"
                description={`${cabin.type} on ${result.flight.flightNumber}`}
                href={flightBookingHref({
                  tripType: 'one-way',
                  flightId: result.flight.flightId,
                  cabinId: cabin.cabinId,
                  passengers: query.passengers,
                  departureAirport: query.departureAirport,
                  arrivalAirport: query.arrivalAirport,
                  departureDate: query.departureDate,
                })}
              />
            )
          : undefined
      }
    />
  );
}
