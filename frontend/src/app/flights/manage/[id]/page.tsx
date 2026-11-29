import type { Metadata } from 'next';
import { FlightEditor } from '../../../../features/flights/manage/flight-editor';
import { ModeratorGate } from '../../../../features/flights/manage/moderator-gate';

export const metadata: Metadata = { title: 'Manage flight | WAYORA', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** One flight of the moderator's airline (FLT-04/05/06/08). See /flights/manage for the rendering reasoning. */
export default async function ManageFlightPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  return <ModeratorGate><FlightEditor key={id} flightId={id} created={query.created === '1'} /></ModeratorGate>;
}
