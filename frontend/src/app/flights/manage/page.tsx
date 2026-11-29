import type { Metadata } from 'next';
import { ModeratorGate } from '../../../features/flights/manage/moderator-gate';
import { FlightList } from '../../../features/flights/manage/flight-list';

export const metadata: Metadata = { title: 'Manage flights | WAYORA', robots: { index: false } };
// Moderator data is per session and changes with every edit: rendered per request, never cached.
export const dynamic = 'force-dynamic';

/**
 * Airline moderator flight list. The route is rendered per request on the server, but the data loads in the
 * browser: the httpOnly session cookie is sent by the browser to the API (ACC-19) and is not forwarded by Server
 * Components in this app, the same approach as the role dashboard (#241).
 */
export default async function ManageFlightsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).page;
  const page = Number(Array.isArray(raw) ? raw[0] : raw);
  return <ModeratorGate><FlightList page={Number.isInteger(page) && page > 1 ? page : 1} /></ModeratorGate>;
}
