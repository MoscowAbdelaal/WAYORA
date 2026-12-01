import { connection } from 'next/server';
import { HotelSearchView } from '../../../features/hotels/hotel-search-view';
import { searchHotels } from '../../../lib/api/hotels';
import { apiErrorText } from '../../../lib/api/errors';
import { parseHotelSearch } from '../../../lib/hotels/search-query';
import type { HotelSearchResponse } from '../../../types/hotels';

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Traveler hotel search. The query string is the stay, so details can return to the same criteria. */
export default async function HotelSearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const raw = await searchParams;
  const parsed = parseHotelSearch({
    cityId: first(raw.cityId),
    countryCode: first(raw.countryCode),
    checkIn: first(raw.checkIn),
    checkOut: first(raw.checkOut),
    guests: first(raw.guests),
    rooms: first(raw.rooms),
    minPrice: first(raw.minPrice),
    maxPrice: first(raw.maxPrice),
    minRating: first(raw.minRating),
    sort: first(raw.sort),
    order: first(raw.order),
    page: first(raw.page),
  });

  let result: HotelSearchResponse | undefined;
  let apiError: string | undefined;
  if (parsed.ready && parsed.query) {
    try {
      result = await searchHotels(parsed.query);
    } catch (error) {
      apiError = apiErrorText(error, 'The hotel search service did not respond. Check the dates and try again.');
    }
  }

  return <HotelSearchView values={parsed.values} errors={parsed.errors} result={result} apiError={apiError} />;
}
