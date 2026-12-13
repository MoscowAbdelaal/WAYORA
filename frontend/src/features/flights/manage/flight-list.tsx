'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Container } from '../../../components/layout/container';
import { PageHeader } from '../../../components/layout/page-header';
import { EmptyState } from '../../../components/ui/empty-state';
import { Card } from '../../../components/ui/card';
import { Skeleton } from '../../../components/ui/skeleton';
import { StatusBadge } from '../../../components/ui/status-badge';
import { listMyFlights } from '../../../lib/api/flight-management';
import { formatDuration, formatMinorUnits } from '../../../lib/utils/flight-format';
import type { ManagedFlightPage } from '../../../types/flights';
import { SearchPagination } from '../search-pagination';
import { ManagedTime } from './managed-time';
import { RequestFailure } from './request-failure';

const linkButton =
  'inline-flex min-h-10 items-center justify-center rounded-lg px-4 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2';

/**
 * The moderator's own flights (GET /api/flights/mine), 10 per page as the backend paginates them (GEN-05), in every
 * status (FLT-30). Reusable: the role dashboard (#241) links here instead of building its own list.
 */
export function FlightList({ page }: { page: number }) {
  const [state, setState] = useState<{ status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ready'; data: ManagedFlightPage }>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    listMyFlights(page)
      .then((data) => !cancelled && setState({ status: 'ready', data }))
      .catch((error: unknown) => !cancelled && setState({ status: 'error', error }));
    return () => {
      cancelled = true;
    };
  }, [page, attempt]);

  return (
    <Container className="space-y-6 py-8">
      <PageHeader
        title="Your airline's flights"
        description="Every flight of your assigned airline, newest departure first. Times are local to each airport."
        actions={
          <>
            <Link href="/flights/manage/new" className={`${linkButton} bg-blue-600 text-white hover:bg-blue-700`}>Create flight</Link>
            <Link href="/flights/manage/policies" className={`${linkButton} border border-zinc-300 bg-surface text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200`}>Airline policies</Link>
          </>
        }
      />
      {state.status === 'loading' && <ul role="status" aria-label="Loading your flights" className="space-y-4">{[0, 1, 2].map((item) => <li key={item}><Card aria-hidden="true"><div className="flex flex-wrap justify-between gap-4"><Skeleton className="h-6 w-64" /><Skeleton className="h-6 w-24 rounded-full" /></div><div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((field) => <Skeleton key={field} className="h-12" />)}</div></Card></li>)}</ul>}
      {state.status === 'error' && <RequestFailure error={state.error} onRetry={retry} />}
      {state.status === 'ready' && state.data.total === 0 && (
        <div className="space-y-3">
          <EmptyState title="No flights yet" description="Your airline has no flights. Create the first one to start selling seats." />
          <p className="text-center"><Link href="/flights/manage/new" className="text-sm font-medium text-blue-700 underline dark:text-blue-300">Create a flight</Link></p>
        </div>
      )}
      {state.status === 'ready' && state.data.items.length > 0 && (
        <>
          <ul className="space-y-4" aria-label="Flights">
            {state.data.items.map((flight) => (
              <li key={flight.id} className="rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                      {flight.flightNumber} · {flight.departureAirport} → {flight.arrivalAirport}
                    </h2>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400">{formatDuration(flight.schedule.durationMinutes)}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={flight.status} />
                    <Link href={`/flights/manage/${encodeURIComponent(flight.id)}`} aria-label={`${flight.status === 'Scheduled' ? 'Manage' : 'View'} flight ${flight.flightNumber}`} className="text-sm font-medium text-blue-700 underline dark:text-blue-300">
                      {flight.status === 'Scheduled' ? 'Manage' : 'View'}
                    </Link>
                  </div>
                </div>
                <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  <div><dt className="text-xs uppercase tracking-wide text-zinc-500">Departs</dt><dd><ManagedTime airport={flight.departureAirport} point={flight.schedule.departure} /></dd></div>
                  <div><dt className="text-xs uppercase tracking-wide text-zinc-500">Arrives</dt><dd><ManagedTime airport={flight.arrivalAirport} point={flight.schedule.arrival} /></dd></div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-zinc-500">Cabins</dt>
                    <dd>
                      {flight.cabins.length === 0 ? (
                        <span className="text-amber-700 dark:text-amber-300">No cabins yet — add cabins before it can be sold.</span>
                      ) : (
                        <ul>
                          {flight.cabins.map((cabin) => (
                            <li key={cabin.id}>{cabin.type}: {formatMinorUnits(cabin.price, cabin.currency)}, {cabin.seatsRemaining} of {cabin.totalSeats} seats free</li>
                          ))}
                        </ul>
                      )}
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
          <SearchPagination label="Flight list pages" page={state.data.page} totalPages={state.data.totalPages} total={state.data.total} hrefFor={(next) => (next > 1 ? `/flights/manage?page=${next}` : '/flights/manage')} />
        </>
      )}
    </Container>
  );
}
