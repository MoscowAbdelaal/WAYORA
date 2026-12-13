import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { Container } from '../../../components/layout/container';
import { PageHeader } from '../../../components/layout/page-header';
import { FeedbackMessage } from '../../../components/ui/feedback-message';
import { FlightSearchForm } from '../../../features/flights/flight-search-form';
import { OneWayResults, RoundTripResults, type OutboundChoice } from '../../../features/flights/flight-search-results';
import { SearchRefinements } from '../../../features/flights/search-refinements';
import { getFlightDetails, isRoundTripResponse, listAirports, searchFlights } from '../../../lib/api/flights';
import { apiFieldErrors, apiStatus, flightErrorText } from '../../../lib/flights/api-errors';
import { flightSearchHref, MAX_SEARCH_DATE, parseFlightSearch, type FlightSearchField } from '../../../lib/flights/search-query';
import type { Airport, FlightSearchResponse } from '../../../types/flights';

export const metadata: Metadata = {
  title: 'Search flights | WAYORA',
  description: 'Search one-way and round-trip flights by airport, local departure date and passengers, then filter by price and cabin class.',
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Traveler flight search (FLT-11, FLT-12(a)(c), FLT-15, GEN-06). Dynamic server rendering: results depend on the
 * address and on live seat counts, so every request renders fresh (connection() + no-store fetches) and the
 * address is the whole search state — shareable, refreshable and restored by Back (GEN-14). Only the form, the
 * refinements panel and the select buttons are Client Components.
 */
export default async function FlightSearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const raw = await searchParams;
  const parsed = parseFlightSearch(Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, first(value)])));

  let airports: Airport[] = [];
  let airportsError: string | undefined;
  try {
    airports = await listAirports();
  } catch (error) {
    airportsError = flightErrorText(error, 'The airport list could not be loaded.');
  }

  let result: FlightSearchResponse | undefined;
  let apiError: string | undefined;
  let nearbyDates: string[] = [];
  const errors: Partial<Record<FlightSearchField, string>> = { ...parsed.errors };
  if (parsed.ready && parsed.query) {
    try {
      result = await searchFlights(parsed.query);
    } catch (error) {
      // GEN-02: the backend's field errors are shown on the matching fields; anything else as a page message.
      const fieldErrors = apiFieldErrors(error);
      Object.assign(errors, fieldErrors);
      if (apiStatus(error) !== 400 || Object.keys(fieldErrors).length === 0) {
        apiError = flightErrorText(error, 'The flight search service did not respond. Try again.');
      }
    }
    if (result && (isRoundTripResponse(result) ? result.outbound.total === 0 || result.return.total === 0 : result.total === 0)) {
      nearbyDates = await findNearbyDates(parsed.query);
    }
  }

  let outbound: OutboundChoice = { status: 'none' };
  if (result && isRoundTripResponse(result) && parsed.values.outboundFlightId) {
    outbound = await loadOutboundChoice(parsed.values.outboundFlightId, parsed.values.outboundCabinId, result.criteria.passengers);
  }

  const airportsByCode = new Map(airports.map((airport) => [airport.iata_code, airport]));
  // Older backend instances may return currency only on individual cabins.
  // Keep price refinements usable for those flight results while the API is updated.
  const resultItems = result
    ? (isRoundTripResponse(result) ? [...result.outbound.items, ...result.return.items] : result.items)
    : [];
  const currency = result?.currency ?? resultItems.flatMap((item) => item.cabins).find((cabin) => cabin.currency)?.currency;

  return (
    <Container className="space-y-8 py-8">
      <PageHeader
        title="Search flights"
        description="Find scheduled flights by airport and the local date at the departure airport. All times are shown in each airport's local time."
      />
      <div id="flight-search">
        {airportsError ? (
          <FeedbackMessage tone="error" title="Flight search is unavailable" action={<Link href={flightSearchHref(parsed.values)} className="inline-flex min-h-11 items-center font-medium underline">Try loading flights again</Link>}>
            {airportsError} Your search details are kept in the address bar.
          </FeedbackMessage>
        ) : (
          <FlightSearchForm key={JSON.stringify(parsed.values)} airports={airports} values={parsed.values} errors={errors} />
        )}
      </div>

      {(result || Object.keys(errors).some((field) => ['cabinType', 'minPrice', 'maxPrice', 'sort', 'order'].includes(field))) && (
        <SearchRefinements key={`refine-${JSON.stringify(parsed.values)}-${currency ?? 'currency-unavailable'}`} values={parsed.values} errors={errors} currency={currency} />
      )}

      {apiError && (
        <FeedbackMessage tone="error" title="Search could not be completed" action={<><a href="#flight-search" className="inline-flex min-h-11 items-center text-sm font-medium underline">Review your search</a><Link href={flightSearchHref(parsed.values)} className="inline-flex min-h-11 items-center text-sm font-medium underline">Try again</Link></>}>
          {apiError}
        </FeedbackMessage>
      )}

      {result && (isRoundTripResponse(result) ? (
        <RoundTripResults result={result} values={parsed.values} airports={airportsByCode} outbound={outbound} nearbyDates={nearbyDates} />
      ) : (
        <OneWayResults result={result} values={parsed.values} airports={airportsByCode} nearbyDates={nearbyDates} />
      ))}

      {!parsed.attempted && !airportsError && (
        <p className="text-sm text-zinc-600 dark:text-zinc-300">Choose your airports, a date and the number of passengers to see available flights.</p>
      )}
    </Container>
  );
}

async function findNearbyDates(query: NonNullable<ReturnType<typeof parseFlightSearch>['query']>): Promise<string[]> {
  const today = new Date().toISOString().slice(0, 10);
  const base = new Date(`${query.departureDate}T12:00:00Z`);
  const offsets = [-1, 1, -2, 2];
  const checked = await Promise.all(offsets.map(async (offset) => {
    const departure = new Date(base.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
    if (departure < today || departure > MAX_SEARCH_DATE) return undefined;
    const returnDate = query.returnDate
      ? new Date(new Date(`${query.returnDate}T12:00:00Z`).getTime() + offset * 86_400_000).toISOString().slice(0, 10)
      : undefined;
    if (returnDate && returnDate > MAX_SEARCH_DATE) return undefined;
    try {
      const result = await searchFlights({ ...query, departureDate: departure, ...(returnDate ? { returnDate } : {}), page: 1, returnPage: 1 });
      const available = isRoundTripResponse(result)
        ? result.outbound.total > 0 && result.return.total > 0
        : result.total > 0;
      return available ? departure : undefined;
    } catch { return undefined; }
  }));
  return checked.filter((date): date is string => Boolean(date)).slice(0, 3);
}

/** Re-reads the chosen outbound flight so its arrival time, cabin and seats are current (stale-data guard). */
async function loadOutboundChoice(flightId: string, cabinId: string, passengers: number): Promise<OutboundChoice> {
  try {
    const details = await getFlightDetails(flightId);
    if (details.status === 'not-found') {
      return { status: 'stale', message: 'The outbound flight you chose has departed, was cancelled or is no longer offered. Choose another outbound flight.' };
    }
    const cabin = details.flight.cabins.find((entry) => entry.cabinId === cabinId);
    if (!cabin) return { status: 'stale', message: 'The cabin you chose is no longer offered on this flight. Choose the outbound flight again.' };
    if (cabin.availableSeats < passengers) {
      return {
        status: 'stale',
        message: `Only ${cabin.availableSeats} ${cabin.availableSeats === 1 ? 'seat is' : 'seats are'} left in ${cabin.type} on ${details.flight.flightNumber}, fewer than your ${passengers} passengers. Choose another outbound option.`,
      };
    }
    return { status: 'selected', flight: details.flight, cabin };
  } catch (error) {
    return { status: 'stale', message: flightErrorText(error, 'Your outbound choice could not be checked. Refresh the results and try again.') };
  }
}
