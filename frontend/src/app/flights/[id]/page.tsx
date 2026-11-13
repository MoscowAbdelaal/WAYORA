import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { FlightDetailsView } from '../../../features/flights/flight-details-view';
import { getFlightDetails } from '../../../lib/api/flights';

/**
 * Flight details (FLT-17). Dynamic server rendering: prices and remaining seats change with every booking, so
 * the page is rendered per request (connection() + a no-store fetch) and never served from a cache. It is a
 * Server Component because it has no interactivity; loading.tsx, error.tsx and not-found.tsx cover the other
 * states.
 */
export default async function FlightDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const result = await getFlightDetails(id);
  if (result.status === 'not-found') notFound();
  return <FlightDetailsView flight={result.flight} />;
}
