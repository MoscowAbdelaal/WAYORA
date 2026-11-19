import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { HotelDetailsView } from '../../../features/hotels/hotel-details-view';
import { getHotelDetails } from '../../../lib/api/hotels';

function first(value: string | string[] | undefined): string | undefined {
  const picked = Array.isArray(value) ? value[0] : value;
  const trimmed = picked?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Hotel details (HTL-02). Rendered per request so reviews and room availability stay current.
 * loading.tsx, error.tsx and not-found.tsx cover the other states. The page stays usable with no dates.
 */
export default async function HotelDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ checkIn?: string | string[]; checkOut?: string | string[] }>;
}) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  const result = await getHotelDetails(id, { checkIn: first(query.checkIn), checkOut: first(query.checkOut) });
  if (result.status === 'not-found') notFound();
  return <HotelDetailsView hotel={result.hotel} dateError={result.dateError} />;
}
