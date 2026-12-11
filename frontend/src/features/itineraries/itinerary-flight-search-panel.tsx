'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { NumberStepper } from '../../components/ui/number-stepper';
import { Spinner } from '../../components/ui/spinner';
import { TextField } from '../../components/ui/text-field';
import { flightDetailsPath, isRoundTripResponse, listAirports } from '../../lib/api/flights';
import { searchItineraryFlights } from '../../lib/api/itineraries';
import { isCalendarDate, MAX_SEARCH_DATE } from '../../lib/flights/search-query';
import { FlightResultCard } from '../flights/flight-result-card';
import { AirportPicker } from '../flights/airport-picker';
import type { Airport, FlightSearchPage, TripType } from '../../types/flights';
import type { ItineraryCity, ItineraryFlightSearchResponse } from '../../types/itineraries';

type SearchRequest = {
  tripType: TripType;
  departureAirport: string;
  passengers: number;
  departureDate: string;
  returnDate?: string;
  page?: number;
  returnPage?: number;
};

function errorMessage(error: unknown) {
  const cause = error as { message?: string | string[]; statusCode?: number };
  if (cause.statusCode === 401) return 'Sign in with a traveler account to search flights for this itinerary.';
  if (cause.statusCode === 404) return 'This itinerary is unavailable. Reload it and try again.';
  if (Array.isArray(cause.message)) return cause.message.join(' ');
  return cause.message || 'Flights could not be searched. Try again.';
}

function dateOnly(value: string) {
  return value.slice(0, 10);
}

function maxPage(result: ItineraryFlightSearchResponse | undefined, segment: 'outbound' | 'return') {
  if (!result) return 1;
  return Math.max(1, ...result.results.map(({ search }) => {
    if (isRoundTripResponse(search)) return segment === 'outbound' ? search.outbound.totalPages : search.return.totalPages;
    return segment === 'outbound' ? search.totalPages : 1;
  }));
}

function FlightOptions({
  title,
  page,
  airports,
}: {
  title: string;
  page: FlightSearchPage;
  airports: Map<string, Airport>;
}) {
  if (page.items.length === 0) {
    return <EmptyState title={`No ${title.toLowerCase()} found`} description="Try another date or passenger count." />;
  }
  return (
    <section aria-label={title} className="space-y-3">
      <h4 className="font-semibold">{title} · {page.total} {page.total === 1 ? 'flight' : 'flights'}</h4>
      <ol className="space-y-3">
        {page.items.map((flight) => (
          <li key={flight.flightId}>
            <FlightResultCard
              flight={flight}
              airports={airports}
              detailsHref={flightDetailsPath(flight.flightId)}
              cabinAction={() => null}
            />
          </li>
        ))}
      </ol>
    </section>
  );
}

export function ItineraryFlightSearchPanel({
  itineraryId,
  startDate,
  lastDayDate,
  destinationCity,
}: {
  itineraryId: string;
  startDate: string;
  lastDayDate?: string;
  destinationCity?: ItineraryCity;
}) {
  const [airports, setAirports] = useState<Airport[]>([]);
  const [airportsLoading, setAirportsLoading] = useState(true);
  const [airportsError, setAirportsError] = useState('');
  const [tripType, setTripType] = useState<TripType>('one-way');
  const [departureAirport, setDepartureAirport] = useState('');
  const [departureDate, setDepartureDate] = useState(dateOnly(startDate));
  const [returnDate, setReturnDate] = useState(lastDayDate ? dateOnly(lastDayDate) : dateOnly(startDate));
  const [passengers, setPassengers] = useState('1');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ItineraryFlightSearchResponse>();
  const [failure, setFailure] = useState('');
  const [searching, setSearching] = useState(false);
  const [outboundPage, setOutboundPage] = useState(1);
  const [returnPage, setReturnPage] = useState(1);
  const [lastRequest, setLastRequest] = useState<SearchRequest>();

  async function loadAirports() {
    setAirportsLoading(true);
    setAirportsError('');
    try {
      setAirports(await listAirports());
    } catch {
      setAirportsError('Airport choices could not be loaded. Try again.');
    } finally {
      setAirportsLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    listAirports().then((items) => { if (active) setAirports(items); })
      .catch(() => { if (active) setAirportsError('Airport choices could not be loaded. Try again.'); })
      .finally(() => { if (active) setAirportsLoading(false); });
    return () => { active = false; };
  }, [itineraryId]);

  const airportMap = useMemo(() => new Map(airports.map((airport) => [airport.iata_code, airport])), [airports]);

  function clearSearch() {
    setResult(undefined);
    setFailure('');
    setLastRequest(undefined);
    setOutboundPage(1);
    setReturnPage(1);
  }

  function update(field: 'tripType' | 'departureAirport' | 'departureDate' | 'returnDate' | 'passengers', value: string) {
    if (field === 'tripType') setTripType(value as TripType);
    else if (field === 'departureAirport') setDepartureAirport(value);
    else if (field === 'departureDate') setDepartureDate(value);
    else if (field === 'returnDate') setReturnDate(value);
    else setPassengers(value);
    setFieldErrors((current) => ({ ...current, [field]: '' }));
    clearSearch();
  }

  async function execute(request: SearchRequest) {
    setSearching(true);
    setFailure('');
    setResult(undefined);
    setLastRequest(request);
    setOutboundPage(request.page ?? 1);
    setReturnPage(request.returnPage ?? 1);
    try {
      setResult(await searchItineraryFlights(itineraryId, request));
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setSearching(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (!airports.some((airport) => airport.iata_code === departureAirport)) errors.departureAirport = 'Choose an airport from the list.';
    if (!departureDate) errors.departureDate = 'Choose a departure date.';
    else if (!isCalendarDate(departureDate)) errors.departureDate = 'Enter the departure date as YYYY-MM-DD.';
    else if (departureDate > MAX_SEARCH_DATE) errors.departureDate = 'Choose a date on or before 31 December 2027.';
    if (tripType === 'round-trip') {
      if (!returnDate) errors.returnDate = 'Choose a return date.';
      else if (!isCalendarDate(returnDate)) errors.returnDate = 'Enter the return date as YYYY-MM-DD.';
      else if (returnDate > MAX_SEARCH_DATE) errors.returnDate = 'Choose a date on or before 31 December 2027.';
      else if (isCalendarDate(departureDate) && returnDate < departureDate) errors.returnDate = 'The return date cannot be earlier than the departure date.';
    }
    const passengerCount = Number(passengers);
    if (!Number.isInteger(passengerCount) || passengerCount < 1 || passengerCount > 9) errors.passengers = 'Enter between 1 and 9 passengers.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    void execute({
      tripType,
      departureAirport,
      passengers: passengerCount,
      departureDate,
      ...(tripType === 'round-trip' ? { returnDate } : {}),
      page: 1,
      ...(tripType === 'round-trip' ? { returnPage: 1 } : {}),
    });
  }

  const airportCount = result?.destinationAirports.length ?? 0;
  const nextOutbound = maxPage(result, 'outbound') > outboundPage;
  const nextReturn = result?.tripType === 'round-trip' && maxPage(result, 'return') > returnPage;

  return (
    <Card title="Flights to your first itinerary city" subtitle="Search live flight availability from an airport you choose. The destination airport or airports come from the itinerary’s first day city; searching does not reserve seats.">
      {!destinationCity || !lastDayDate ? (
        <p className="text-sm text-muted">Add itinerary days before searching for flights.</p>
      ) : (
        <>
          <p className="mb-4 text-sm text-muted">Destination: <strong>{destinationCity.name}</strong> · outbound date defaults to the itinerary start date, and the return date defaults to its final day.</p>
          {airportsError && <div className="mb-4"><FeedbackMessage tone="error" title="Airport choices unavailable" action={<Button type="button" size="sm" variant="outline" onClick={() => void loadAirports()}>Try again</Button>}>{airportsError}</FeedbackMessage></div>}
          {airportsLoading ? <Spinner label="Loading airports…" /> : airports.length === 0 ? <p className="text-sm text-muted">No airports are available to search from.</p> : <form onSubmit={submit} className="space-y-4">
            <fieldset disabled={searching} className="space-y-4">
              <legend className="sr-only">Flight search</legend>
              <div className="flex flex-wrap gap-4">
                {(['one-way', 'round-trip'] as const).map((type) => <label key={type} className="inline-flex min-h-11 items-center gap-2 text-sm font-medium">
                  <input type="radio" name="itinerary-trip-type" value={type} checked={tripType === type} onChange={() => update('tripType', type)} className="size-4 accent-[var(--color-brand)]" />
                  {type === 'one-way' ? 'One-way' : 'Round trip'}
                </label>)}
              </div>
            <AirportPicker id="itinerary-flight-origin" name="departureAirport" label="From airport" airports={airports} value={departureAirport} onChange={(value) => update('departureAirport', value)} error={fieldErrors.departureAirport} hint="The destination city is fixed by the itinerary’s first day." />
            <div className={`grid items-start gap-4 ${tripType === 'round-trip' ? 'sm:grid-cols-2' : 'sm:grid-cols-2'}`}>
              <TextField id="itinerary-flight-departure-date" label="Outbound date" type="date" value={departureDate} min={new Date().toISOString().slice(0, 10)} max={MAX_SEARCH_DATE} onChange={(event) => update('departureDate', event.target.value)} error={fieldErrors.departureDate} required />
              {tripType === 'round-trip' && <TextField id="itinerary-flight-return-date" label="Return date" type="date" value={returnDate} min={departureDate || undefined} max={MAX_SEARCH_DATE} onChange={(event) => update('returnDate', event.target.value)} error={fieldErrors.returnDate} required />}
              <NumberStepper id="itinerary-flight-passengers" name="passengers" label="Passengers" value={passengers} onChange={(value) => update('passengers', value)} min={1} max={9} error={fieldErrors.passengers} />
            </div>
            <Button type="submit" isLoading={searching} disabled={searching}>
              {searching ? 'Searching flights…' : 'Search flights'}
            </Button>
            </fieldset>
          </form>}

          {failure && <div className="mt-4"><FeedbackMessage tone="error" title="Flight search unavailable" action={lastRequest && <Button type="button" size="sm" variant="outline" onClick={() => void execute(lastRequest)}>Try again</Button>}>{failure}</FeedbackMessage></div>}
          {searching && <div className="mt-4"><Spinner label="Searching flights…" /></div>}
          {result?.status === 'unsupported-destination' && <div className="mt-4"><EmptyState title={`Flights to ${result.destinationCity.name} are unavailable`} description={result.reason === 'no-distinct-destination-airport' ? 'Choose a different origin airport; the itinerary city has no other airport to fly to.' : 'No seeded destination airports are mapped to this itinerary city.'} /></div>}
          {result?.status === 'searched' && <section className="mt-5 space-y-5" aria-label="Itinerary flight results">
            <p aria-live="polite" className="text-sm text-muted">{airportCount} destination {airportCount === 1 ? 'airport' : 'airports'} in {result.destinationCity.name} · {result.departureAirport} · {dateOnly(result.departureDate)}{result.returnDate ? ` to ${dateOnly(result.returnDate)}` : ''} · {passengers} {Number(passengers) === 1 ? 'passenger' : 'passengers'}</p>
            {result.results.map(({ arrivalAirport, search }) => {
              const destination = airportMap.get(arrivalAirport);
              return <section key={arrivalAirport} className="space-y-4 rounded-xl border border-line p-4" aria-label={`Flights to ${arrivalAirport}`}>
                <h3 className="text-lg font-semibold">{destination ? `${destination.city.name} · ${arrivalAirport} · ${destination.name}` : arrivalAirport}</h3>
                {isRoundTripResponse(search) ? <div className="space-y-5">
                  <p className="text-sm text-muted">{search.compatibility.description}</p>
                  <FlightOptions title="Outbound flights" page={search.outbound} airports={airportMap} />
                  <FlightOptions title="Return options" page={search.return} airports={airportMap} />
                </div> : <FlightOptions title="Available flights" page={search} airports={airportMap} />}
              </section>;
            })}
            {lastRequest && <nav aria-label="Flight result pages" className="flex flex-wrap gap-3">
              <Button type="button" variant="outline" disabled={searching || outboundPage <= 1} onClick={() => void execute({ ...lastRequest, page: outboundPage - 1 })}>Previous outbound page</Button>
              <span className="self-center text-sm text-muted">Outbound page {outboundPage} of {maxPage(result, 'outbound')}</span>
              <Button type="button" variant="outline" disabled={searching || !nextOutbound} onClick={() => void execute({ ...lastRequest, page: outboundPage + 1 })}>Next outbound page</Button>
              {result.tripType === 'round-trip' && <>
                <Button type="button" variant="outline" disabled={searching || returnPage <= 1} onClick={() => void execute({ ...lastRequest, returnPage: returnPage - 1 })}>Previous return page</Button>
                <span className="self-center text-sm text-muted">Return page {returnPage} of {maxPage(result, 'return')}</span>
                <Button type="button" variant="outline" disabled={searching || !nextReturn} onClick={() => void execute({ ...lastRequest, returnPage: returnPage + 1 })}>Next return page</Button>
              </>}
            </nav>}
          </section>}
        </>
      )}
    </Card>
  );
}
