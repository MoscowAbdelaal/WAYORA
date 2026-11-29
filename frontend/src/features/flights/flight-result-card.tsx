import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  describeDayOffset,
  formatClock,
  formatDuration,
  formatLocalDate,
  formatMinorUnits,
  localDayOffset,
  utcOffsetOf,
} from '../../lib/utils/flight-format';
import type { Airport, FlightSearchCabin, FlightSearchResult, FlightTimePoint } from '../../types/flights';

/**
 * One search result (FLT-11, GEN-06). Every value comes from GET /api/flights/search: local times are the
 * backend's airport-local fields, the duration is its `durationMinutes`, prices and seats are its cabin values.
 * City names come from GET /api/airports. Nothing is converted or recalculated here.
 */
export function FlightResultCard({
  flight,
  airports,
  detailsHref,
  cabinAction,
  highlighted = false,
  notice,
}: {
  flight: FlightSearchResult;
  airports: Map<string, Airport>;
  detailsHref: string;
  cabinAction: (cabin: FlightSearchCabin) => ReactNode;
  highlighted?: boolean;
  notice?: ReactNode;
}) {
  const offset = localDayOffset(flight.departureLocalTime, flight.arrivalLocalTime);
  const from = airports.get(flight.departureAirport);
  const to = airports.get(flight.arrivalAirport);
  return (
    <article
      aria-label={`${flight.airline.name} flight ${flight.flightNumber}, ${flight.departureAirport} to ${flight.arrivalAirport}`}
      className={`rounded-xl border bg-white p-4 shadow-sm sm:p-5 dark:bg-zinc-900 ${highlighted ? 'border-blue-500 ring-2 ring-blue-500/30' : 'border-zinc-200 dark:border-zinc-800'}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {flight.airline.logoUrl && (
            // Logos come from the media service on configurable hosts, so a plain img is used instead of next/image.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={flight.airline.logoUrl} alt={`${flight.airline.name} logo`} className="h-10 w-10 shrink-0 rounded-lg border border-zinc-200 object-contain dark:border-zinc-800" />
          )}
          <div>
            <p className="font-semibold text-zinc-900 dark:text-zinc-50">{flight.airline.name}</p>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">Flight {flight.flightNumber}</p>
          </div>
        </div>
        <Link href={detailsHref} aria-label={`Flight details for ${flight.flightNumber}`} className="rounded text-sm font-medium text-blue-700 underline focus:outline-none focus:ring-2 focus:ring-blue-600 dark:text-blue-300">
          Flight details
        </Link>
      </header>

      <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-start gap-2 sm:gap-4">
        <TimeColumn label="Departs" code={flight.departureAirport} city={from?.city.name} local={flight.departureLocalTime} point={flight.schedule.departure} utc={flight.departureTime} />
        <div className="pt-5 text-center text-xs text-zinc-500 dark:text-zinc-400">
          <span className="block font-medium text-zinc-800 dark:text-zinc-200">{formatDuration(flight.schedule.durationMinutes)}</span>
          <span aria-hidden="true">──✈──</span>
          <span className="sr-only">Duration</span>
        </div>
        <TimeColumn
          label="Arrives"
          code={flight.arrivalAirport}
          city={to?.city.name}
          local={flight.arrivalLocalTime}
          point={flight.schedule.arrival}
          utc={flight.arrivalTime}
          dayOffset={offset}
          align="right"
        />
      </div>

      {notice && <div className="mt-3">{notice}</div>}

      <ul className="mt-4 divide-y divide-zinc-200 border-t border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800" aria-label={`Cabins on ${flight.flightNumber}`}>
        {flight.cabins.map((cabin) => (
          <li key={cabin.cabinId} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium text-zinc-900 dark:text-zinc-100">{cabin.type}</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {cabin.freeBaggageAllowance} free {cabin.freeBaggageAllowance === 1 ? 'bag' : 'bags'}, up to {cabin.maxBaggageWeightKg} kg each ·{' '}
                {cabin.availableSeats} {cabin.availableSeats === 1 ? 'seat' : 'seats'} left
              </p>
            </div>
            <div className="flex items-center justify-between gap-4 sm:justify-end">
              <p className="text-right">
                <span className="block text-lg font-semibold text-zinc-900 dark:text-zinc-50">{formatMinorUnits(cabin.price, cabin.currency)}</span>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">per passenger</span>
              </p>
              {cabinAction(cabin)}
            </div>
          </li>
        ))}
      </ul>
    </article>
  );
}

function TimeColumn({
  label,
  code,
  city,
  local,
  point,
  utc,
  dayOffset = 0,
  align = 'left',
}: {
  label: string;
  code: string;
  city?: string;
  local: string;
  point: FlightTimePoint;
  utc: string;
  dayOffset?: number;
  align?: 'left' | 'right';
}) {
  const offset = utcOffsetOf(point.local);
  const dayNote = describeDayOffset(dayOffset);
  return (
    <div className={align === 'right' ? 'text-right' : ''}>
      <p className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{label}</p>
      <p className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
        <time dateTime={utc}>{formatClock(local)}</time>
        {dayNote && (
          <sup className="ml-1 rounded bg-amber-100 px-1 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300" title="Arrives on a different local day">
            {dayNote}
          </sup>
        )}
      </p>
      <p className="text-sm text-zinc-700 dark:text-zinc-300">{formatLocalDate(local)}</p>
      <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">{code}{city ? ` · ${city}` : ''}</p>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Local time at {code}{point.timeZone ? ` (${point.timeZone}${offset ? `, UTC${offset}` : ''})` : ''}
      </p>
    </div>
  );
}
