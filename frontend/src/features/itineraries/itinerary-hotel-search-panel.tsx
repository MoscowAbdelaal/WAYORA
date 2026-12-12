'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Combobox } from '../../components/ui/combobox';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { NumberStepper } from '../../components/ui/number-stepper';
import { searchItineraryHotels } from '../../lib/api/itineraries';
import { hotelDetailsHref, type HotelSearchValues } from '../../lib/hotels/search-query';
import type { ItineraryCityGroup } from '../../types/itineraries';
import type { HotelSearchResponse } from '../../types/hotels';
import { apiFieldErrors } from '../../lib/api/field-errors';

function stayDate(value: string) {
  return new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

function searchError(error: unknown) {
  const cause = error as { message?: string | string[]; statusCode?: number };
  if (cause.statusCode === 401) return 'Sign in with a traveler account to search stays for this itinerary.';
  if (cause.statusCode === 404) return 'This itinerary city group is no longer available. Reload the itinerary and try again.';
  if (Array.isArray(cause.message)) return cause.message.join(' ');
  if (cause.message) return cause.message;
  return 'Hotel availability could not be checked. Try again.';
}

export function ItineraryHotelSearchPanel({ itineraryId, cityGroups }: {
  itineraryId: string;
  cityGroups: ItineraryCityGroup[];
}) {
  const [groupStartDayId, setGroupStartDayId] = useState(cityGroups[0]?.dayIds[0] ?? '');
  const [guests, setGuests] = useState('1');
  const [rooms, setRooms] = useState('1');
  const [result, setResult] = useState<HotelSearchResponse>();
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [searching, setSearching] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const groups = cityGroups.filter((group) => group.dayIds[0]);
  const options = groups.map((group) => ({
    value: group.dayIds[0],
    label: `${group.city.name} · Days ${group.startDayNumber}–${group.endDayNumber} · ${stayDate(group.startDate)} to ${stayDate(group.endDate)}`,
  }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setFieldErrors({});
    setResult(undefined);
    setSearching(true);
    try {
      setResult(await searchItineraryHotels(itineraryId, {
        groupStartDayId,
        guests: Number(guests),
        rooms: Number(rooms),
      }));
    } catch (cause) {
      const fields = apiFieldErrors(cause);
      const knownFields = Object.fromEntries(Object.entries(fields).filter(([field]) => ['groupStartDayId', 'guests', 'rooms'].includes(field)));
      setFieldErrors(knownFields);
      setError(Object.keys(knownFields).length ? '' : searchError(cause));
    } finally {
      setSearching(false);
    }
  }

  return (
    <Card title="Stays along your itinerary" subtitle="Search hotels for a city group using its planned dates. Availability is checked by the hotel search service; this does not create a reservation.">
      {groups.length === 0 ? <p className="text-sm text-muted">Add itinerary days to search for stays by city group.</p> : <form ref={formRef} onSubmit={submit} className="space-y-4">
        <fieldset disabled={searching} aria-busy={searching} className="space-y-4 disabled:opacity-80">
          <Combobox id="itinerary-hotel-group" label="City group" value={groupStartDayId} onChange={(value) => { setGroupStartDayId(value); setResult(undefined); setError(''); setFieldErrors({}); }} options={options} required clearable={false} error={fieldErrors.groupStartDayId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberStepper id="itinerary-hotel-guests" name="guests" label="Guests" value={guests} onChange={(value) => { setGuests(value); setResult(undefined); setError(''); setFieldErrors({}); }} min={1} max={20} error={fieldErrors.guests} />
            <NumberStepper id="itinerary-hotel-rooms" name="rooms" label="Rooms" value={rooms} onChange={(value) => { setRooms(value); setResult(undefined); setError(''); setFieldErrors({}); }} min={1} max={10} error={fieldErrors.rooms} />
          </div>
        </fieldset>
        <p className="text-sm text-muted">Check-in uses the group’s first day; check-out is the day after its last day.</p>
        <Button type="submit" isLoading={searching} disabled={!groupStartDayId || searching}>
          {searching ? 'Searching stays…' : 'Search available stays'}
        </Button>
      </form>}

      {error && <div className="mt-4"><FeedbackMessage tone="error" title="Stay search unavailable" action={<Button type="button" size="sm" variant="outline" onClick={() => formRef.current?.requestSubmit()}>Try again</Button>}>{error}</FeedbackMessage></div>}
      {result && result.total === 0 && <div className="mt-4"><EmptyState title="No available stays in this group" description={`No hotel has rooms available from ${stayDate(result.criteria.checkIn)} to ${stayDate(result.criteria.checkOut)} for ${result.criteria.guests} ${result.criteria.guests === 1 ? 'guest' : 'guests'} and ${result.criteria.rooms} ${result.criteria.rooms === 1 ? 'room' : 'rooms'}.`} /></div>}
      {result && result.items.length > 0 && <section className="mt-5 space-y-3" aria-label="Available stays for itinerary city group">
        <p aria-live="polite" className="text-sm text-muted">{result.total} {result.total === 1 ? 'stay' : 'stays'} for {stayDate(result.criteria.checkIn)} to {stayDate(result.criteria.checkOut)}, {result.criteria.guests} {result.criteria.guests === 1 ? 'guest' : 'guests'}, {result.criteria.rooms} {result.criteria.rooms === 1 ? 'room' : 'rooms'}.</p>
        <ul className="space-y-3">{result.items.map((hotel) => {
          const values: HotelSearchValues = {
            cityId: result.criteria.city?.city_id ?? '', countryCode: '',
            checkIn: result.criteria.checkIn, checkOut: result.criteria.checkOut,
            guests: String(result.criteria.guests), rooms: String(result.criteria.rooms),
            minPrice: '', maxPrice: '', minRating: '', sort: '', order: '', page: '',
          };
          return <li key={hotel.id}><Link href={hotelDetailsHref(hotel.id, values)} aria-label={`View details for ${hotel.name}`} className="group flex min-h-24 gap-3 rounded-xl border border-line bg-surface p-3 transition-colors hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
            {hotel.photos[0] && <span className="relative h-20 w-24 shrink-0 overflow-hidden rounded-lg bg-surface-muted"><Image src={hotel.photos[0].url} alt="" fill sizes="96px" unoptimized className="object-cover" /></span>}
            <span className="min-w-0 flex-1"><span className="block font-semibold text-foreground group-hover:underline">{hotel.name}</span><span className="block text-sm text-muted">{hotel.city.name}, {hotel.country.name}</span><span className="mt-1 block text-sm text-muted">{hotel.availableRoomCount} {hotel.availableRoomCount === 1 ? 'room' : 'rooms'} available</span></span>
          </Link></li>;
        })}</ul>
      </section>}
    </Card>
  );
}
