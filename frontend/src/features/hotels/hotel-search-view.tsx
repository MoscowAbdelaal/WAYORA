import Link from 'next/link';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { TextField } from '../../components/ui/text-field';
import { hotelDetailsHref, hotelSearchHref, type HotelSearchValues } from '../../lib/hotels/search-query';
import { formatStayDate } from '../../lib/utils/hotel-format';
import type { HotelSearchResponse } from '../../types/hotels';

export function HotelSearchView({
  values,
  errors,
  result,
  apiError,
}: {
  values: HotelSearchValues;
  errors: Record<string, string>;
  result?: HotelSearchResponse;
  apiError?: string;
}) {
  return (
    <Container className="py-8">
      <PageHeader
        title="Search hotels"
        description="Results use the hotel and room availability returned for these exact dates. A room is not treated as free outside that stay."
      />
      <form method="get" action="/hotels/search" className="space-y-6" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField id="cityId" name="cityId" label="City id" defaultValue={values.cityId} error={errors.cityId} hint="Canonical city id, such as cairo. Provide a city or a country." />
          <TextField id="countryCode" name="countryCode" label="Country code" defaultValue={values.countryCode} error={errors.countryCode} hint="Two-letter country code, such as EG." />
          <TextField id="checkIn" name="checkIn" label="Check-in" type="date" defaultValue={values.checkIn} error={errors.checkIn} required />
          <TextField id="checkOut" name="checkOut" label="Check-out" type="date" defaultValue={values.checkOut} error={errors.checkOut} required />
          <TextField id="guests" name="guests" label="Guests" type="number" min={1} inputMode="numeric" defaultValue={values.guests} error={errors.guests} required />
          <TextField id="rooms" name="rooms" label="Rooms" type="number" min={1} inputMode="numeric" defaultValue={values.rooms} error={errors.rooms} hint="Leave blank to search for 1 room." />
        </div>
        {errors.destination && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{errors.destination}</p>}
        <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <legend className="mb-2 text-sm font-medium text-zinc-800 dark:text-zinc-200">Filters and sorting</legend>
          <TextField id="minPrice" name="minPrice" label="Minimum nightly price" type="number" min={0} inputMode="numeric" defaultValue={values.minPrice} error={errors.minPrice} hint="Minor units. Applied to the cheapest qualifying room." />
          <TextField id="maxPrice" name="maxPrice" label="Maximum nightly price" type="number" min={0} inputMode="numeric" defaultValue={values.maxPrice} error={errors.maxPrice} hint="Minor units. Inclusive." />
          <TextField id="minRating" name="minRating" label="Minimum rating" type="number" min={1} max={5} inputMode="numeric" defaultValue={values.minRating} error={errors.minRating} hint="1 to 5. Unrated hotels are excluded." />
          <label className="flex flex-col gap-1.5 text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Sort
            <select id="sort" name="sort" defaultValue={values.sort} aria-invalid={errors.sort ? true : undefined} className="min-h-10 rounded-lg border border-zinc-300 bg-surface px-3 py-2 font-normal text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100">
              <option value="">Name</option>
              <option value="price">Price</option>
              <option value="rating">Rating</option>
            </select>
            {errors.sort && <span role="alert" className="text-xs font-normal text-red-700">{errors.sort}</span>}
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Order
            <select id="order" name="order" defaultValue={values.order} aria-invalid={errors.order ? true : undefined} className="min-h-10 rounded-lg border border-zinc-300 bg-surface px-3 py-2 font-normal text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100">
              <option value="">Default</option>
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </select>
            {errors.order && <span role="alert" className="text-xs font-normal text-red-700">{errors.order}</span>}
          </label>
        </fieldset>
        <button type="submit" className="inline-flex min-h-10 items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
          Search hotels
        </button>
      </form>

      {apiError && (
        <div className="mt-8">
          <FeedbackMessage tone="error" title="Search could not be completed">
            {apiError}
          </FeedbackMessage>
        </div>
      )}

      {result && result.total === 0 && (
        <div className="mt-8">
          <EmptyState
            title="No hotels match this stay"
            description={`No hotel has a room free for every night from ${formatStayDate(result.criteria.checkIn)} to ${formatStayDate(result.criteria.checkOut)} with these guests, rooms, and filters.`}
          />
        </div>
      )}

      {result && result.items.length > 0 && (
        <section className="mt-8 space-y-4" aria-label="Hotel search results">
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            {result.total} {result.total === 1 ? 'hotel' : 'hotels'} for {formatStayDate(result.criteria.checkIn)} to {formatStayDate(result.criteria.checkOut)}, {result.criteria.guests} {result.criteria.guests === 1 ? 'guest' : 'guests'}, {result.criteria.rooms} {result.criteria.rooms === 1 ? 'room' : 'rooms'}.
            {result.filters.minPrice !== null || result.filters.maxPrice !== null ? ' Price filters use the cheapest qualifying room.' : ''}
          </p>
          <ul className="space-y-4">
            {result.items.map((hotel) => (
              <li key={hotel.id} className="rounded-xl border border-zinc-200 bg-surface p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                      <Link href={hotelDetailsHref(hotel.id, values)} className="hover:underline">{hotel.name}</Link>
                    </h2>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400">{hotel.city.name}, {hotel.country.name}</p>
                    <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{hotel.starClassification}-star hotel</p>
                    {hotel.description && <p className="mt-2 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-300">{hotel.description}</p>}
                  </div>
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {hotel.availableRoomCount} {hotel.availableRoomCount === 1 ? 'room' : 'rooms'} free for these dates
                  </p>
                </div>
              </li>
            ))}
          </ul>
          {result.totalPages > 1 && (
            <nav aria-label="Search pages" className="flex flex-wrap items-center gap-3 text-sm">
              {result.page > 1 && <Link href={hotelSearchHref(values, result.page - 1)} className="font-medium text-blue-600 underline">Previous page</Link>}
              <span>Page {result.page} of {result.totalPages}</span>
              {result.page < result.totalPages && <Link href={hotelSearchHref(values, result.page + 1)} className="font-medium text-blue-600 underline">Next page</Link>}
            </nav>
          )}
        </section>
      )}
    </Container>
  );
}
