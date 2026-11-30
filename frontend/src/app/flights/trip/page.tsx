import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Container } from '../../../components/layout/container';
import { FlightDetailsView } from '../../../features/flights/flight-details-view';
import { getFlightDetails } from '../../../lib/api/flights';
import { flightSearchHref, parseFlightSearch } from '../../../lib/flights/search-query';

export const metadata: Metadata = {
  title: 'Round-trip details | WAYORA',
  description: 'Both segments of a round trip: airports, local times, cabins, baggage and cancellation policies.',
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Both segments of a candidate round trip (FLT-12(a), FLT-17). Dynamic SSR for the same reason as the single
 * flight page; both flights are loaded in parallel. Either flight missing or hidden is the friendly not-found page.
 * Selection stays on the results page, where the pairing rule is applied.
 */
export default async function RoundTripDetailsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const raw = Object.fromEntries(Object.entries(await searchParams).map(([key, value]) => [key, first(value)]));
  const outboundId = raw.outboundFlightId;
  const returnId = raw.returnFlightId;
  if (!outboundId || !returnId) notFound();
  const [outbound, inbound] = await Promise.all([getFlightDetails(outboundId), getFlightDetails(returnId)]);
  if (outbound.status === 'not-found' || inbound.status === 'not-found') notFound();

  const context = parseFlightSearch({ ...raw, returnFlightId: undefined });
  const back = context.ready ? flightSearchHref(context.values) : '/flights/search';
  return (
    <Container className="space-y-10 py-8">
      <nav aria-label="Breadcrumb">
        <Link href={back} className="inline-flex items-center text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">
          ← {context.ready ? 'Back to results' : 'Search flights'}
        </Link>
      </nav>
      <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
        Round trip {outbound.flight.departure.airport.iataCode} ⇄ {outbound.flight.arrival.airport.iataCode}
      </h1>
      <p className="text-sm text-zinc-600 dark:text-zinc-300">
        A round trip is booked as one booking and cancelled as a whole, using the outbound flight&apos;s cancellation policy.
      </p>
      <FlightDetailsView flight={outbound.flight} segmentLabel="Outbound flight" />
      <hr className="border-zinc-200 dark:border-zinc-800" />
      <FlightDetailsView flight={inbound.flight} segmentLabel="Return flight" />
    </Container>
  );
}
