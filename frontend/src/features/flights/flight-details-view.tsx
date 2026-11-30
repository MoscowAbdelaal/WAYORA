import Link from 'next/link';
import type { ReactNode } from 'react';
import { Card } from '../../components/ui/card';
import { StatusBadge } from '../../components/ui/status-badge';
import {
  describeCancellationTiers,
  formatDuration,
  formatLocalDateTime,
  formatMinorUnits,
} from '../../lib/utils/flight-format';
import type { FlightCabin, FlightDetails, FlightEndpoint } from '../../types/flights';

/**
 * Presentational flight details (FLT-17). Renders only values provided by GET /api/flights/:id.
 *
 * `back` returns to the search results the traveler came from (criteria kept, GEN-14). `cabinAction` adds a
 * selection control per cabin when the page knows the search context. `segmentLabel` renders the view as one
 * segment of a round trip (no page chrome, h2 heading).
 */
export function FlightDetailsView({
  flight,
  back = { href: '/flights/search', label: 'Search flights' },
  cabinAction,
  segmentLabel,
}: {
  flight: FlightDetails;
  back?: { href: string; label: string };
  cabinAction?: (cabin: FlightCabin) => ReactNode;
  segmentLabel?: string;
}) {
  const Heading = segmentLabel ? 'h2' : 'h1';
  return (
    <div className={segmentLabel ? 'space-y-6' : 'mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6'}>
      {!segmentLabel && (
        <nav aria-label="Breadcrumb">
          <Link
            href={back.href}
            className="inline-flex items-center text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            ← {back.label}
          </Link>
        </nav>
      )}
      {segmentLabel && <p className="text-sm font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">{segmentLabel}</p>}
      <header className="flex flex-wrap items-center gap-4">
        {flight.airline.logoUrl && (
          // Logos are served by the media service from configurable hosts, so a plain img is used instead of next/image.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={flight.airline.logoUrl}
            alt={`${flight.airline.name} logo`}
            className="h-12 w-12 shrink-0 rounded-lg border border-zinc-200 object-contain dark:border-zinc-800"
          />
        )}
        <div>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {flight.airline.name} ({flight.airline.code})
          </p>
          <Heading className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">Flight {flight.flightNumber}</Heading>
        </div>
        {/* GET /api/flights/:id only returns flights that are still bookable (FLT-30), so this page always shows Scheduled. */}
        <p className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400 sm:ml-auto">
          <StatusBadge status="Scheduled" />
          <span>Open for booking</span>
        </p>
      </header>

      <Card>
        <div className="grid gap-6 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
          <Endpoint label="Departure" endpoint={flight.departure} />
          <div className="text-center text-sm text-zinc-500 dark:text-zinc-400">
            <span className="block text-xs uppercase tracking-wide">Duration</span>
            <span className="text-base font-medium text-zinc-900 dark:text-zinc-100">{formatDuration(flight.durationMinutes)}</span>
          </div>
          <Endpoint label="Arrival" endpoint={flight.arrival} />
        </div>
      </Card>

      <Card title="Cabins" subtitle="Prices are per passenger. Availability can change until you book.">
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {flight.cabins.map((cabin) => (
            <li key={cabin.cabinId} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-medium text-zinc-900 dark:text-zinc-100">{cabin.type}</p>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  Free baggage: {cabin.freeBaggageAllowance} {cabin.freeBaggageAllowance === 1 ? 'bag' : 'bags'}, up to{' '}
                  {cabin.maxBaggageWeightKg} kg per bag
                </p>
              </div>
              <div className="flex items-center justify-between gap-4 sm:justify-end">
                <div className="text-left sm:text-right">
                  <p className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">{formatMinorUnits(cabin.price, cabin.currency)}</p>
                  <p className={`text-sm ${cabin.soldOut ? 'font-medium text-red-600 dark:text-red-400' : 'text-zinc-500 dark:text-zinc-400'}`}>
                    {cabin.soldOut
                      ? 'Sold out'
                      : `${cabin.availableSeats} ${cabin.availableSeats === 1 ? 'seat' : 'seats'} remaining`}
                  </p>
                </div>
                {cabinAction && !cabin.soldOut && cabinAction(cabin)}
              </div>
            </li>
          ))}
        </ul>
        {flight.cabins.length === 0 && (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">No cabins have been configured for this flight yet.</p>
        )}
      </Card>

      <Card title="Cancellation policy" subtitle="Days are counted as calendar days before departure, at the departure airport.">
        {flight.cancellationPolicy.configured && flight.cancellationPolicy.tiers.length > 0 ? (
          <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-700 dark:text-zinc-300">
            {describeCancellationTiers(flight.cancellationPolicy.tiers).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-700 dark:text-zinc-300">
            This airline has not set a cancellation policy, so cancellations are not refunded.
          </p>
        )}
      </Card>
    </div>
  );
}

function Endpoint({ label, endpoint }: { label: string; endpoint: FlightEndpoint }) {
  const { airport } = endpoint;
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{label}</p>
      <p className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">{airport.iataCode}</p>
      <p className="text-sm text-zinc-700 dark:text-zinc-300">{airport.name}</p>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        {airport.city.name}, {airport.country.name}
      </p>
      <p className="mt-2 font-medium text-zinc-900 dark:text-zinc-100">
        <time dateTime={endpoint.time}>{formatLocalDateTime(endpoint.localTime)}</time>
      </p>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Local time at {airport.iataCode} ({endpoint.timeZone}, UTC{endpoint.utcOffset})
      </p>
    </div>
  );
}
