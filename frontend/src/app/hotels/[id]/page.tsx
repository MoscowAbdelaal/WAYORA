import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { HotelDetailsView } from '../../../features/hotels/hotel-details-view';
import { apiErrorText } from '../../../lib/api/errors';
import { getAvailableRooms, getHotelDetails } from '../../../lib/api/hotels';
import { hotelSearchHref, type HotelSearchValues } from '../../../lib/hotels/search-query';
import type { DatedStayRooms } from '../../../types/hotels';

function first(value: string | string[] | undefined): string | undefined {
  const picked = Array.isArray(value) ? value[0] : value;
  const trimmed = picked?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Hotel details. Rendered per request so reviews and room availability stay current.
 * Dated rooms come from the stay-availability endpoint, not from a client-side guess.
 */
export default async function HotelDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  const checkIn = first(query.checkIn);
  const checkOut = first(query.checkOut);
  const criteria: HotelSearchValues = {
    cityId: first(query.cityId) ?? '',
    countryCode: first(query.countryCode) ?? '',
    checkIn: checkIn ?? '',
    checkOut: checkOut ?? '',
    guests: first(query.guests) ?? '',
    rooms: first(query.rooms) ?? '',
    minPrice: first(query.minPrice) ?? '',
    maxPrice: first(query.maxPrice) ?? '',
    minRating: first(query.minRating) ?? '',
    sort: first(query.sort) ?? '',
    order: first(query.order) ?? '',
    page: first(query.page) ?? '',
  };
  const hasSearch = Object.entries(criteria).some(([key, value]) => key !== 'checkIn' && key !== 'checkOut' && value !== '') || Boolean(checkIn || checkOut);
  const result = await getHotelDetails(id, { checkIn, checkOut });
  if (result.status === 'not-found') notFound();

  let stayRooms: DatedStayRooms | undefined;
  let stayRoomError: string | undefined;
  if (checkIn && checkOut && !result.dateError) {
    try {
      stayRooms = await getAvailableRooms(id, { checkIn, checkOut });
    } catch (error) {
      stayRoomError = apiErrorText(error, 'Room availability could not be checked for these dates.');
    }
  }

  return (
    <HotelDetailsView
      hotel={result.hotel}
      dateError={result.dateError}
      dateFieldErrors={result.dateFieldErrors}
      stayRooms={stayRooms}
      stayRoomError={stayRoomError}
      searchHref={hasSearch ? hotelSearchHref(criteria) : undefined}
      criteria={hasSearch ? criteria : undefined}
    />
  );
}
