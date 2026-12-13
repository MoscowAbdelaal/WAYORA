'use client';

import Link from 'next/link';
import { formatMinorUnits } from '../../lib/utils/flight-format';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { TextField } from '../../components/ui/text-field';
import { Button } from '../../components/ui/button';
import { NumberStepper } from '../../components/ui/number-stepper';
import { Combobox } from '../../components/ui/combobox';
import { CountryPicker, CityPicker } from '../../components/ui/reference-pickers';
import { getReferenceCatalog } from '../../lib/api/reference-data';
import type { ReferenceCatalog } from '../../types/reference-data';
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
  const router = useRouter();
  const [catalog, setCatalog] = useState<ReferenceCatalog>();
  const [catalogError, setCatalogError] = useState('');
  const [cityId, setCityId] = useState(values.cityId);
  const [countryCode, setCountryCode] = useState(values.countryCode);
  const [checkIn, setCheckIn] = useState(values.checkIn);
  const [checkOut, setCheckOut] = useState(values.checkOut);
  const [guests, setGuests] = useState(values.guests || '1');
  const [rooms, setRooms] = useState(values.rooms || '1');
  const [sort, setSort] = useState(values.sort);
  const [order, setOrder] = useState(values.order);
  const [attempted, setAttempted] = useState(false);
  const [searching, setSearching] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const maximumDate = '2027-12-31';
  useEffect(() => {
    let active = true;
    getReferenceCatalog().then((data) => { if (active) setCatalog(data); })
      .catch(() => { if (active) setCatalogError('Destination options could not be loaded.'); });
    return () => { active = false; };
  }, []);
  function retryCatalog() {
    setCatalogError('');
    getReferenceCatalog().then(setCatalog).catch(() => setCatalogError('Destination options could not be loaded.'));
  }
  function submitSearch(event: FormEvent<HTMLFormElement>) {
    setAttempted(true);
    const invalid = !cityId && !countryCode || !checkIn || !checkOut || checkIn > maximumDate || checkOut > maximumDate || checkOut <= checkIn || !Number.isInteger(Number(guests)) || Number(guests) < 1 || Number(guests) > 20 || !Number.isInteger(Number(rooms)) || Number(rooms) < 1 || Number(rooms) > 10;
    if (invalid) {
      event.preventDefault();
      return;
    }
    setSearching(true);
  }
  return (
    <Container className="py-8">
      <PageHeader
        title="Search hotels"
        description="Results use the hotel and room availability returned for these exact dates. A room is not treated as free outside that stay."
      />
      <form method="get" action="/hotels/search" onSubmit={submitSearch} className="space-y-6" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          {catalog ? <div role="group" aria-label="Destination" aria-describedby={(errors.destination || (attempted && !cityId && !countryCode)) ? 'hotel-destination-error' : undefined} className="grid gap-4 sm:col-span-2 sm:grid-cols-2"><CityPicker id="hotel-city" name="cityId" label="Destination city" catalog={catalog} value={cityId} onChange={(value) => { setCityId(value); setCountryCode(catalog.cities.find((city) => city.city_id === value)?.country_code ?? ''); }} /><CountryPicker id="hotel-country" name="countryCode" label="Or search a country" catalog={catalog} value={countryCode} onChange={(value) => { setCountryCode(value); setCityId(''); }} />{(errors.destination || (attempted && !cityId && !countryCode)) && <p id="hotel-destination-error" role="alert" className="text-sm text-danger sm:col-span-2">{errors.destination || 'Choose a city or country.'}</p>}</div> : <div className="sm:col-span-2">{catalogError ? <FeedbackMessage tone="error" title="Destinations unavailable" action={<Button type="button" variant="outline" onClick={retryCatalog}>Retry</Button>}>{catalogError}</FeedbackMessage> : <p role="status" className="text-sm text-muted">Loading destination choices…</p>}</div>}
          <TextField id="checkIn" name="checkIn" label="Check-in" type="date" value={checkIn} min={today} max={maximumDate} onChange={(event) => setCheckIn(event.target.value)} error={errors.checkIn || (attempted && !checkIn ? 'Choose a check-in date.' : checkIn > maximumDate ? 'Choose a date on or before 31 December 2027.' : undefined)} required />
          <TextField id="checkOut" name="checkOut" label="Check-out" type="date" value={checkOut} min={checkIn || today} max={maximumDate} onChange={(event) => setCheckOut(event.target.value)} error={errors.checkOut || (attempted && !checkOut ? 'Choose a check-out date.' : checkOut > maximumDate ? 'Choose a date on or before 31 December 2027.' : attempted && checkIn && checkOut && checkOut <= checkIn ? 'Check-out must be after check-in.' : undefined)} required />
          <NumberStepper id="guests" name="guests" label="Guests" value={guests} onChange={setGuests} min={1} max={20} error={errors.guests || (attempted && (!Number.isInteger(Number(guests)) || Number(guests) < 1 || Number(guests) > 20) ? 'Enter between 1 and 20 guests.' : undefined)} />
          <NumberStepper id="rooms" name="rooms" label="Rooms" value={rooms} onChange={setRooms} min={1} max={10} error={errors.rooms || (attempted && (!Number.isInteger(Number(rooms)) || Number(rooms) < 1 || Number(rooms) > 10) ? 'Enter between 1 and 10 rooms.' : undefined)} />
        </div>
        <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <legend className="mb-2 text-sm font-medium text-zinc-800 dark:text-zinc-200">Filters and sorting</legend>
          <TextField id="minPrice" name="minPrice" label="Minimum nightly price" type="number" min={0} inputMode="numeric" defaultValue={values.minPrice} error={errors.minPrice} hint="Minor units. Applied to the cheapest qualifying room." />
          <TextField id="maxPrice" name="maxPrice" label="Maximum nightly price" type="number" min={0} inputMode="numeric" defaultValue={values.maxPrice} error={errors.maxPrice} hint="Minor units. Inclusive." />
          <TextField id="minRating" name="minRating" label="Minimum rating" type="number" min={1} max={5} inputMode="numeric" defaultValue={values.minRating} error={errors.minRating} hint="1 to 5. Unrated hotels are excluded." />
          <Combobox id="sort" name="sort" label="Sort" value={sort} onChange={(value) => { setSort(value); if (!value) setOrder(''); }} options={[{ value: '', label: 'Recommended order (name)' }, { value: 'price', label: 'Price' }, { value: 'rating', label: 'Rating' }]} error={errors.sort} clearable={false} />
          <Combobox id="order" name="order" label="Order" value={order} onChange={setOrder} options={[{ value: '', label: 'Default' }, { value: 'asc', label: 'Ascending' }, { value: 'desc', label: 'Descending' }]} error={errors.order} disabled={!sort} clearable={false} />
        </fieldset>
        <div className="flex justify-end">
          <Button type="submit" disabled={!catalog || searching} isLoading={searching}>{searching ? 'Searching…' : 'Search stays'}</Button>
        </div>
      </form>

      {apiError && (
        <div className="mt-8">
          <FeedbackMessage tone="error" title="Search could not be completed" action={<Button type="button" variant="outline" onClick={() => router.refresh()}>Retry search</Button>}>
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
          <div className="flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className="text-sm text-muted">
            {result.total} {result.total === 1 ? 'hotel' : 'hotels'} for {formatStayDate(result.criteria.checkIn)} to {formatStayDate(result.criteria.checkOut)}, {result.criteria.guests} {result.criteria.guests === 1 ? 'guest' : 'guests'}, {result.criteria.rooms} {result.criteria.rooms === 1 ? 'room' : 'rooms'}.
            {result.filters.minPrice !== null || result.filters.maxPrice !== null ? ' Price filters use the cheapest qualifying room.' : ''}
          </p>
          {(values.minPrice || values.maxPrice || values.minRating || values.sort) && <Link className="min-h-11 inline-flex items-center font-semibold text-brand underline" href={hotelSearchHref({ ...values, minPrice: '', maxPrice: '', minRating: '', sort: '', order: '', page: '' })}>Clear filters</Link>}
          </div>
          <ul className="space-y-4">
            {result.items.map((hotel) => (
              <li key={hotel.id}>
                <Link
                  href={hotelDetailsHref(hotel.id, values)}
                  aria-label={`View details for ${hotel.name}`}
                  className="group block rounded-xl border border-zinc-200 bg-surface p-5 transition-colors hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 flex-1 gap-4">
                      {hotel.photos[0] && <div className="relative aspect-[4/3] w-32 shrink-0 overflow-hidden rounded-control bg-surface-muted sm:w-44"><Image src={hotel.photos[0].url} alt="" fill sizes="(max-width: 640px) 128px, 176px" unoptimized className="object-cover" /></div>}
                      <div>
                        <h2 className="text-lg font-semibold text-zinc-900 group-hover:underline dark:text-zinc-50">{hotel.name}</h2>
                        <p className="text-sm text-zinc-500 dark:text-zinc-400">{hotel.city.name}, {hotel.country.name}</p>
                        <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{hotel.starClassification}-star hotel</p>
                        {hotel.description && <p className="mt-2 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-300">{hotel.description}</p>}
                      </div>
                    </div>
                    <div className="shrink-0 text-sm sm:text-right">
                      {hotel.nightlyPrice != null && hotel.currency && <p className="font-semibold text-fg">From {formatMinorUnits(hotel.nightlyPrice, hotel.currency)} per night</p>}
                      <p className="text-muted">{hotel.availableRoomCount} {hotel.availableRoomCount === 1 ? 'room' : 'rooms'} free for these dates</p>
                    </div>
                  </div>
                </Link>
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
