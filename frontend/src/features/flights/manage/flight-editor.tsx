'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Container } from '../../../components/layout/container';
import { FeedbackMessage } from '../../../components/ui/feedback-message';
import { Card } from '../../../components/ui/card';
import { Skeleton } from '../../../components/ui/skeleton';
import { StatusBadge } from '../../../components/ui/status-badge';
import { getMyFlight } from '../../../lib/api/flight-management';
import { formatDuration } from '../../../lib/utils/flight-format';
import type { ManagedFlight } from '../../../types/flights';
import { CabinEditor } from './cabin-editor';
import { CancelFlight } from './cancel-flight';
import { ManagedTime } from './managed-time';
import { RequestFailure } from './request-failure';
import { ScheduleEditor } from './schedule-editor';

/**
 * One flight of the moderator's airline (GET /api/flights/mine/:id): schedule (FLT-05), cabins (FLT-04/05),
 * extra-baggage overrides (FLT-08) and cancellation (FLT-06). Only Scheduled flights are editable (FLT-30); other
 * statuses are shown read-only with the reason. Reusable from the role dashboard (#241).
 */
export function FlightEditor({ flightId, created = false }: { flightId: string; created?: boolean }) {
  const [flight, setFlight] = useState<ManagedFlight | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    getMyFlight(flightId)
      .then((loaded) => {
        if (cancelled) return;
        setFlight(loaded);
        setError(null);
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(failure);
      });
    return () => {
      cancelled = true;
    };
  }, [flightId, revision]);

  if (error && !flight) {
    return <Container className="py-8"><RequestFailure error={error} onRetry={() => { setError(null); reload(); }} /></Container>;
  }
  if (!flight) return <Container className="max-w-4xl space-y-6 py-8" role="status" aria-label="Loading flight"><span className="sr-only">Loading flight…</span><Skeleton className="h-4 w-28" /><div className="flex justify-between gap-4"><Skeleton className="h-9 w-64" /><Skeleton className="h-7 w-24 rounded-full" /></div><Card><Skeleton className="h-5 w-40" /><Skeleton className="mt-5 h-20 w-full" /></Card><Card><Skeleton className="h-5 w-40" /><Skeleton className="mt-5 h-32 w-full" /></Card></Container>;

  const editable = flight.status === 'Scheduled';
  return (
    <Container className="max-w-4xl space-y-6 py-8">
      <nav aria-label="Breadcrumb"><Link href="/flights/manage" className="text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">← Your flights</Link></nav>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">Flight {flight.flightNumber}</h1>
          <p className="text-zinc-600 dark:text-zinc-300">{flight.departureAirport} → {flight.arrivalAirport} · {formatDuration(flight.schedule.durationMinutes)}</p>
        </div>
        <StatusBadge status={flight.status} />
      </header>
      {created && <FeedbackMessage tone="success" title="Flight created">It is Scheduled. Add at least one cabin so travelers can find and book it.</FeedbackMessage>}
      {!editable && (
        <FeedbackMessage tone="info" title={`This flight is ${flight.status}`}>
          Only Scheduled flights can be edited or cancelled{flight.status === 'Departed' ? '; its departure time has passed' : ''}. The details below are read-only.
        </FeedbackMessage>
      )}
      {error !== null && <RequestFailure error={error} onRetry={reload} />}
      <dl className="grid gap-4 rounded-xl border border-zinc-200 bg-surface p-4 text-sm sm:grid-cols-2 dark:border-zinc-800 dark:bg-zinc-900">
        <div><dt className="text-xs uppercase tracking-wide text-zinc-500">Departs</dt><dd><ManagedTime airport={flight.departureAirport} point={flight.schedule.departure} /></dd></div>
        <div><dt className="text-xs uppercase tracking-wide text-zinc-500">Arrives</dt><dd><ManagedTime airport={flight.arrivalAirport} point={flight.schedule.arrival} /></dd></div>
      </dl>
      <ScheduleEditor key={`${flight.departureAirport}:${flight.arrivalAirport}:${flight.schedule.departure.utc}:${flight.schedule.arrival.utc}`} flight={flight} editable={editable} onSaved={reload} />
      <CabinEditor key={flight.cabins.map((cabin) => cabin.id).join(',')} flight={flight} editable={editable} onSaved={reload} />
      <CancelFlight flight={flight} onCancelled={reload} />
    </Container>
  );
}
