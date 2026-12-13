import Link from 'next/link';
import type { ReactNode } from 'react';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { flightDetailsPath } from '../../lib/api/flights';
import { flightBookingHref } from '../../lib/flights/booking-handoff';
import {
  flightSearchHref,
  flightSearchPageHref,
  refineFlightSearchHref,
  searchContextParams,
  type FlightSearchValues,
} from '../../lib/flights/search-query';
import { formatCalendarDate, formatClock, formatLocalDate, formatMinorUnits } from '../../lib/utils/flight-format';
import type {
  Airport,
  FlightCabin,
  FlightDetails,
  FlightSearchPage,
  OneWaySearchResponse,
  RoundTripSearchResponse,
} from '../../types/flights';
import { BookSelectionButton } from './book-selection-button';
import { FlightResultCard } from './flight-result-card';
import { RefreshResultsButton } from './refresh-results-button';
import { SearchPagination } from './search-pagination';

/** The round-trip outbound choice, re-read from GET /api/flights/:id so it is current even on another page. */
export type OutboundChoice =
  | { status: 'none' }
  | { status: 'selected'; flight: FlightDetails; cabin: FlightCabin }
  | { status: 'stale'; message: string };

function detailsHref(flightId: string, values: FlightSearchValues): string {
  const query = searchContextParams(values).toString();
  return query ? `${flightDetailsPath(flightId)}?${query}` : flightDetailsPath(flightId);
}

/** Both segments of a candidate round trip on one details page, with the search kept for "Back to results". */
export function tripDetailsHref(outboundFlightId: string, returnFlightId: string, values: FlightSearchValues): string {
  const params = searchContextParams(values);
  params.set('outboundFlightId', outboundFlightId);
  params.set('returnFlightId', returnFlightId);
  return `/flights/trip?${params.toString()}`;
}

function hasRefinements(values: FlightSearchValues): boolean {
  return Boolean(values.cabinType || values.minPrice || values.maxPrice || values.sort);
}

function NoFlights({ values, description, nearbyDates = [] }: { values: FlightSearchValues; description: string; nearbyDates?: string[] }) {
  return (
    <div className="space-y-3">
      <EmptyState title="No flights found" description={description} />
      {nearbyDates.length > 0 && <section aria-label="Nearby dates with flights" className="text-center"><h3 className="font-semibold">Nearby dates with available flights</h3><ul className="mt-2 flex flex-wrap justify-center gap-2">{nearbyDates.map((date) => {
        const departureDate = new Date(`${date}T12:00:00Z`);
        const previousDate = new Date(`${values.departureDate}T12:00:00Z`);
        const offset = Math.round((departureDate.getTime() - previousDate.getTime()) / 86_400_000);
        const returnDate = values.tripType === 'round-trip' && values.returnDate ? new Date(`${values.returnDate}T12:00:00Z`) : undefined;
        return <li key={date}><Link className="inline-flex min-h-11 items-center rounded-full border border-line px-4 font-medium text-brand underline-offset-4 hover:underline" href={flightSearchHref({ ...values, departureDate: date, returnDate: returnDate ? new Date(returnDate.getTime() + offset * 86_400_000).toISOString().slice(0, 10) : '' })}>{new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(departureDate)}</Link></li>;
      })}</ul></section>}
      <p className="flex flex-wrap justify-center gap-4 text-sm">
        <a href="#flight-search" className="font-medium text-blue-700 underline dark:text-blue-300">Change your search</a>
        {hasRefinements(values) && (
          <Link href={refineFlightSearchHref(values, { cabinType: '', minPrice: '', maxPrice: '', sort: '', order: '' })} className="font-medium text-blue-700 underline dark:text-blue-300">
            Clear filters
          </Link>
        )}
      </p>
    </div>
  );
}

function ResultsFreshness() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-600 dark:text-zinc-300">
      <p>Seats and prices are live and can change until you book.</p>
      <RefreshResultsButton />
    </div>
  );
}

export function OneWayResults({ result, values, airports, nearbyDates }: { result: OneWaySearchResponse; values: FlightSearchValues; airports: Map<string, Airport>; nearbyDates?: string[] }) {
  const { criteria } = result;
  if (result.total === 0) {
    return (
      <NoFlights
        values={values}
        nearbyDates={nearbyDates}
        description={`No scheduled flight from ${criteria.departureAirport} to ${criteria.arrivalAirport} on ${formatCalendarDate(criteria.departureDate)} has ${criteria.passengers} ${criteria.passengers === 1 ? 'seat' : 'seats'} available${hasRefinements(values) ? ' with these filters' : ''}.`}
      />
    );
  }
  return (
    <section aria-labelledby="one-way-results-heading" className="space-y-4">
      <h2 id="one-way-results-heading" className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
        {result.total} {result.total === 1 ? 'flight' : 'flights'} · {criteria.departureAirport} → {criteria.arrivalAirport} · {formatCalendarDate(criteria.departureDate)} · {criteria.passengers} {criteria.passengers === 1 ? 'passenger' : 'passengers'}
      </h2>
      <ResultsFreshness />
      <ol className="space-y-4">
        {result.items.map((flight) => (
          <li key={flight.flightId}>
            <FlightResultCard
              flight={flight}
              airports={airports}
              detailsHref={detailsHref(flight.flightId, values)}
              cabinAction={(cabin) => (
                <BookSelectionButton
                  label="Select"
                  description={`${cabin.type} on ${flight.flightNumber}`}
                  href={flightBookingHref({
                    tripType: 'one-way',
                    flightId: flight.flightId,
                    cabinId: cabin.cabinId,
                    passengers: criteria.passengers,
                    departureAirport: criteria.departureAirport,
                    arrivalAirport: criteria.arrivalAirport,
                    departureDate: criteria.departureDate,
                  })}
                />
              )}
            />
          </li>
        ))}
      </ol>
      <SearchPagination label="Flight result pages" page={result.page} totalPages={result.totalPages} total={result.total} hrefFor={(page) => flightSearchPageHref(values, 'outbound', page)} />
    </section>
  );
}

/**
 * Round-trip results (FLT-12(a)). The backend returns the outbound and return options as two separately paginated
 * lists plus its pairing rule; it does not return ready-made pairs. To keep pairs valid the traveler chooses the
 * outbound flight and cabin first (kept in the address through filters, sorting and pages), and only return options
 * that satisfy the published rule — departing after the chosen outbound arrives, compared as UTC instants from the
 * API — can be selected. Both segments then go to the booking flow together, which revalidates the pair.
 */
export function RoundTripResults({
  result,
  values,
  airports,
  outbound,
  nearbyDates,
}: {
  result: RoundTripSearchResponse;
  values: FlightSearchValues;
  airports: Map<string, Airport>;
  outbound: OutboundChoice;
  nearbyDates?: string[];
}) {
  const { criteria } = result;
  if (result.outbound.total === 0 || result.return.total === 0) {
    return (
      <NoFlights
        values={values}
        nearbyDates={nearbyDates}
        description={`No round trip ${criteria.departureAirport} ⇄ ${criteria.arrivalAirport} leaving ${formatCalendarDate(criteria.departureDate)} and returning ${formatCalendarDate(criteria.returnDate)} has a combinable outbound and return flight with ${criteria.passengers} ${criteria.passengers === 1 ? 'seat' : 'seats'}${hasRefinements(values) ? ' with these filters' : ''}.`}
      />
    );
  }
  const chosen = outbound.status === 'selected' ? outbound : null;
  const outboundArrival = chosen ? Date.parse(chosen.flight.arrival.time) : null;
  const clearSelectionHref = flightSearchHref({ ...values, outboundFlightId: '', outboundCabinId: '' });

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
        Round trip · {criteria.departureAirport} ⇄ {criteria.arrivalAirport} · {formatCalendarDate(criteria.departureDate)} – {formatCalendarDate(criteria.returnDate)} · {criteria.passengers} {criteria.passengers === 1 ? 'passenger' : 'passengers'}
      </h2>
      <ResultsFreshness />
      <p className="text-sm text-zinc-600 dark:text-zinc-300">{result.compatibility.description}</p>

      <ol className="flex flex-col gap-2 text-sm sm:flex-row sm:gap-6" aria-label="Round-trip steps">
        <li className={chosen ? 'text-zinc-500' : 'font-semibold text-blue-700 dark:text-blue-300'} aria-current={chosen ? undefined : 'step'}>1. Choose your outbound flight</li>
        <li className={chosen ? 'font-semibold text-blue-700 dark:text-blue-300' : 'text-zinc-500'} aria-current={chosen ? 'step' : undefined}>2. Choose a return that fits it</li>
      </ol>

      {outbound.status === 'stale' && (
        <FeedbackMessage tone="error" title="Your outbound choice is no longer available" action={<Link href={clearSelectionHref} className="text-sm font-medium underline">Choose another outbound flight</Link>}>
          {outbound.message}
        </FeedbackMessage>
      )}

      {chosen && (
        <section aria-label="Selected outbound flight" className="rounded-xl border border-blue-300 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950">
          <p className="text-sm font-semibold text-blue-900 dark:text-blue-100">
            Outbound: {chosen.flight.airline.name} {chosen.flight.flightNumber} · {chosen.cabin.type} · {formatMinorUnits(chosen.cabin.price, chosen.cabin.currency)} per passenger
          </p>
          <p className="text-sm text-blue-900 dark:text-blue-100">
            {chosen.flight.departure.airport.iataCode} {formatClock(chosen.flight.departure.localTime)} ({formatLocalDate(chosen.flight.departure.localTime)}) → {chosen.flight.arrival.airport.iataCode}{' '}
            {formatClock(chosen.flight.arrival.localTime)} ({formatLocalDate(chosen.flight.arrival.localTime)}), local times
          </p>
          <Link href={clearSelectionHref} className="mt-2 inline-block text-sm font-medium text-blue-800 underline dark:text-blue-200">Change outbound flight</Link>
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Leg
          title={`Outbound · ${criteria.departureAirport} → ${criteria.arrivalAirport} · ${formatCalendarDate(criteria.departureDate)}`}
          page={result.outbound}
          values={values}
          leg="outbound"
          airports={airports}
          renderAction={(flight, cabin) => {
            const isChosen = chosen?.flight.flightId === flight.flightId && chosen.cabin.cabinId === cabin.cabinId;
            return isChosen ? (
              <span className="inline-flex min-h-8 items-center rounded-lg bg-blue-600 px-3 text-xs font-medium text-white" aria-label={`Selected outbound: ${cabin.type} on ${flight.flightNumber}`}>Selected ✓</span>
            ) : (
              <Link
                href={flightSearchHref({ ...values, outboundFlightId: flight.flightId, outboundCabinId: cabin.cabinId })}
                scroll={false}
                className="inline-flex min-h-8 items-center rounded-lg border border-blue-600 px-3 text-xs font-medium text-blue-700 hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:text-blue-300 dark:hover:bg-blue-950"
                aria-label={`Choose outbound ${cabin.type} on ${flight.flightNumber}`}
              >
                Choose outbound
              </Link>
            );
          }}
          highlight={(flightId) => chosen?.flight.flightId === flightId}
        />
        <Leg
          title={`Return · ${criteria.arrivalAirport} → ${criteria.departureAirport} · ${formatCalendarDate(criteria.returnDate)}`}
          page={result.return}
          values={values}
          leg="return"
          airports={airports}
          notice={(flight) =>
            outboundArrival !== null && Date.parse(flight.departureTime) <= outboundArrival ? (
              <p className="text-sm text-amber-800 dark:text-amber-300">Departs before your outbound flight lands, so it cannot be combined with it.</p>
            ) : null
          }
          renderAction={(flight, cabin) => {
            if (!chosen) return <span className="text-xs text-zinc-500 dark:text-zinc-400">Choose an outbound flight first</span>;
            if (Date.parse(flight.departureTime) <= (outboundArrival as number)) {
              return <span className="text-xs text-zinc-500 dark:text-zinc-400" aria-label={`${cabin.type} on ${flight.flightNumber} cannot be combined`}>Not combinable</span>;
            }
            return (
              <BookSelectionButton
                label="Select round trip"
                description={`${chosen.flight.flightNumber} ${chosen.cabin.type} out, ${flight.flightNumber} ${cabin.type} back`}
                href={flightBookingHref({
                  tripType: 'round-trip',
                  flightId: chosen.flight.flightId,
                  cabinId: chosen.cabin.cabinId,
                  returnFlightId: flight.flightId,
                  returnCabinId: cabin.cabinId,
                  passengers: criteria.passengers,
                  departureAirport: criteria.departureAirport,
                  arrivalAirport: criteria.arrivalAirport,
                  departureDate: criteria.departureDate,
                  returnDate: criteria.returnDate,
                })}
              />
            );
          }}
          extraLink={(flight) =>
            chosen ? (
              <Link href={tripDetailsHref(chosen.flight.flightId, flight.flightId, values)} aria-label={`View both flights with return ${flight.flightNumber}`} className="text-sm font-medium text-blue-700 underline dark:text-blue-300">
                View both flights
              </Link>
            ) : null
          }
        />
      </div>
    </div>
  );
}

function Leg({
  title,
  page,
  values,
  leg,
  airports,
  renderAction,
  highlight,
  notice,
  extraLink,
}: {
  title: string;
  page: FlightSearchPage;
  values: FlightSearchValues;
  leg: 'outbound' | 'return';
  airports: Map<string, Airport>;
  renderAction: (flight: FlightSearchPage['items'][number], cabin: FlightSearchPage['items'][number]['cabins'][number]) => ReactNode;
  highlight?: (flightId: string) => boolean;
  notice?: (flight: FlightSearchPage['items'][number]) => ReactNode;
  extraLink?: (flight: FlightSearchPage['items'][number]) => ReactNode;
}) {
  return (
    <section aria-label={leg === 'outbound' ? 'Outbound flights' : 'Return flights'} className="space-y-4">
      <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">{title}</h3>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">{page.total} {page.total === 1 ? 'option' : 'options'}</p>
      <ol className="space-y-4">
        {page.items.map((flight) => (
          <li key={flight.flightId} className="space-y-2">
            <FlightResultCard
              flight={flight}
              airports={airports}
              detailsHref={detailsHref(flight.flightId, values)}
              highlighted={highlight?.(flight.flightId)}
              notice={notice?.(flight)}
              cabinAction={(cabin) => renderAction(flight, cabin)}
            />
            {extraLink?.(flight)}
          </li>
        ))}
      </ol>
      <SearchPagination
        label={leg === 'outbound' ? 'Outbound result pages' : 'Return result pages'}
        page={page.page}
        totalPages={page.totalPages}
        total={page.total}
        hrefFor={(next) => flightSearchPageHref(values, leg, next)}
      />
    </section>
  );
}
