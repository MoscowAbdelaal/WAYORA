'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '../../components/auth/auth-provider';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Skeleton } from '../../components/ui/skeleton';
import { getReferenceCatalog } from '../../lib/api/reference-data';
import { searchPublicItineraries, listItineraries } from '../../lib/api/itineraries';
import { getHotelDetails, searchHotels } from '../../lib/api/hotels';
import { listHotelReservations } from '../../lib/api/hotel-reservations';
import { formatMinorUnits } from '../../lib/utils/flight-format';
import { rankRecommendations, type RecommendationCandidate } from './ranking';

type Destination = { cityId: string; cityName: string; countryCode: string; countryName: string; count: number };
type Stay = { id: string; name: string; cityId: string; cityName: string; countryName: string; rating: number; reviewCount: number; price: number; currency: string } & RecommendationCandidate;

export function HomeRecommendations() {
  const router = useRouter();
  const { user, loading: sessionLoading } = useAuth();
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [stays, setStays] = useState<Stay[]>([]);
  const [personalCity, setPersonalCity] = useState<Destination>();
  const [excludedHotelIds, setExcludedHotelIds] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [destinationError, setDestinationError] = useState('');
  const [stayError, setStayError] = useState('');
  const [retry, setRetry] = useState(0);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (sessionLoading) return;
    let active = true;
    const checkInDate = new Date();
    checkInDate.setUTCDate(checkInDate.getUTCDate() + 7);
    const checkOutDate = new Date(checkInDate);
    checkOutDate.setUTCDate(checkOutDate.getUTCDate() + 1);
    const checkIn = checkInDate.toISOString().slice(0, 10);
    const checkOut = checkOutDate.toISOString().slice(0, 10);
    const traveler = user?.role === 'Registered User';
    Promise.all([
      getReferenceCatalog().catch(() => undefined),
      searchPublicItineraries({ page: 1, limit: 50 }).catch(() => undefined),
      traveler ? listItineraries(1, 50).catch(() => undefined) : Promise.resolve(undefined),
      traveler ? listHotelReservations().catch(() => undefined) : Promise.resolve(undefined),
    ])
      .then(async ([refs, trips, ownTrips, ownReservations]) => {
        if (!active) return;
        const cityCounts = new Map<string, number>();
        if (refs && trips) for (const trip of trips.items) for (const city of trip.cities ?? []) cityCounts.set(city.city_id, (cityCounts.get(city.city_id) ?? 0) + 1);
        const sharedDestinations = refs && trips ? [...cityCounts].map(([cityId, count]) => {
          const city = refs.cities.find((item) => item.city_id === cityId);
          const country = city && refs.countries.find((item) => item.code === city.country_code);
          return city && country ? { cityId, cityName: city.name, countryCode: country.code, countryName: country.name, count } : undefined;
        }).filter((item): item is Destination => Boolean(item)).sort((a, b) => b.count - a.count || a.cityName.localeCompare(b.cityName)) : [];
        setDestinations(sharedDestinations.slice(0, 6));
        setDestinationError(!refs ? 'Destination reference data could not be loaded.' : !trips ? 'Public itinerary destinations could not be loaded.' : '');

        if (refs && ownTrips?.items.length) {
          const nextCityId = ownTrips.items.flatMap((trip) => trip.cityIds ?? [])[0];
          const city = refs.cities.find((item) => item.city_id === nextCityId);
          const country = city && refs.countries.find((item) => item.code === city.country_code);
          if (city && country) setPersonalCity({ cityId: city.city_id, cityName: city.name, countryCode: country.code, countryName: country.name, count: 0 });
        }
        const booked = new Set((ownReservations ? [...ownReservations.upcoming, ...ownReservations.past] : [])
          .filter((booking) => (booking.status === 'Confirmed' || booking.status === 'Pending Payment') && booking.checkIn < checkOut && booking.checkOut > checkIn)
          .map((booking) => booking.hotelId));
        setExcludedHotelIds(booked);

        if (!refs) {
          setStayError('Stay recommendations could not be loaded because destination data is unavailable.');
          setStays([]);
          return;
        }
        const countryCodes = [...new Set([...sharedDestinations.map((item) => item.countryCode), ...refs.countries.map((item) => item.code)])].slice(0, 4);
        const hotelPages = await Promise.all(countryCodes.map((countryCode) => searchHotels({ countryCode, checkIn, checkOut, guests: 1, rooms: 1 }).catch(() => undefined)));
        const candidates = hotelPages.flatMap((page) => page?.items ?? []).slice(0, 8);
        const details = await Promise.all(candidates.map((item) => getHotelDetails(item.id, { checkIn, checkOut }).catch(() => undefined)));
        if (active) setStayError(hotelPages.some((page) => !page) || details.some((item) => !item)
          ? 'Some stay recommendations could not be checked. Retry to refresh the live availability and prices.'
          : '');
        const available = details.flatMap((result) => {
          if (!result || result.status !== 'found' || result.hotel.averageRating == null || result.hotel.reviewCount <= 0) return [];
          const room = result.hotel.roomAvailability.rooms?.slice().sort((a, b) => (a.price ?? Number.MAX_SAFE_INTEGER) - (b.price ?? Number.MAX_SAFE_INTEGER))[0];
          if (!room?.price || !room.currency) return [];
          const hotel = result.hotel;
          const rating = hotel.averageRating;
          if (rating == null) return [];
          return [{ id: hotel.id, name: hotel.name, cityId: hotel.city.city_id, cityName: hotel.city.name, countryName: hotel.country.name,
            rating, reviewCount: hotel.reviewCount, price: room.price, currency: room.currency,
            priceMinor: room.price, available: true, active: true } satisfies Stay];
        });
        if (active) setStays(available);
      })
      .catch((cause: unknown) => {
        const message = (cause as { message?: string | string[] })?.message;
        if (active) setDestinationError(Array.isArray(message) ? message.join(' ') : message || 'Destination recommendations are temporarily unavailable.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [retry, user, sessionLoading]);

  const ranked = rankRecommendations(stays, { excludedIds: excludedHotelIds }).filter((item) => !dismissed.has(item.id));
  const lowest = [...rankRecommendations(stays, { excludedIds: excludedHotelIds })].sort((a, b) => a.price - b.price).filter((item) => !dismissed.has(`lowest:${item.id}`)).slice(0, 3);
  const dismiss = (id: string) => setDismissed((current) => new Set(current).add(id));
  const displayDestination = (item: Destination, why: string, key: string, explanation = `This city appears in the first 50 public itinerary results.`) => <Card key={key} className="relative h-full">
    <button type="button" aria-label={`Dismiss ${item.cityName} destination recommendation`} onClick={() => dismiss(key)} className="absolute right-2 top-2 grid size-11 place-items-center rounded-full text-muted hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">×</button>
    <p className="text-xs font-semibold uppercase tracking-wide text-brand">{item.countryName}</p>
    <h3 className="mt-2 font-display text-xl font-bold">{item.cityName}</h3>
    <p className="mt-1 text-sm text-muted">{why}</p>
    <details className="mt-3 text-xs text-muted"><summary className="min-h-11 cursor-pointer content-center font-semibold">Why am I seeing this?</summary><p>{explanation}</p></details>
    <Link className="mt-2 inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline" href={`/hotels/search?cityId=${encodeURIComponent(item.cityId)}&checkIn=${dateOffset(7)}&checkOut=${dateOffset(8)}&guests=1&rooms=1`}>Search stays in {item.cityName}</Link>
  </Card>;

  return <div className="space-y-10">
    <section aria-labelledby="popular-destinations-title">
      <div className="mb-5"><h2 id="popular-destinations-title" className="font-display text-2xl font-bold sm:text-3xl">Destinations in shared itineraries</h2><p className="mt-2 text-sm text-muted">Places counted from public itineraries, not booking or search activity.</p></div>
      {loading ? <RecommendationSkeleton /> : destinationError ? <FeedbackMessage tone="error" title="Destination recommendations unavailable" action={<Button variant="outline" onClick={() => { setLoading(true); setDestinationError(''); setStayError(''); setRetry((value) => value + 1); }}>Try again</Button>}>{destinationError}</FeedbackMessage> : destinations.filter((item) => !dismissed.has(`destination:${item.cityId}`)).length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{destinations.filter((item) => !dismissed.has(`destination:${item.cityId}`)).map((item) => displayDestination(item, `Mentioned in ${item.count} public ${item.count === 1 ? 'itinerary' : 'itineraries'}`, `destination:${item.cityId}`))}</div> : <EmptyState title="No shared destinations yet" description="Public itinerary destinations will appear when travelers share trips." />}
    </section>
    <section aria-labelledby="top-stays-title">
      <div className="mb-5"><h2 id="top-stays-title" className="font-display text-2xl font-bold sm:text-3xl">Top-rated available stays</h2><p className="mt-2 text-sm text-muted">Rating and price are from hotel data for a one-night stay beginning {dateOffset(7)}. Only currently searchable stays with reviews are shown.</p></div>
      {stayError && <div className="mb-4"><FeedbackMessage tone="error" title="Stay recommendations could not be refreshed" action={<Button variant="outline" onClick={() => { setLoading(true); setDestinationError(''); setStayError(''); setRetry((value) => value + 1); }}>Try again</Button>}>{stayError}</FeedbackMessage></div>}
      {loading ? <RecommendationSkeleton /> : ranked.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{ranked.slice(0, 3).map((item) => <StayCard key={item.id} item={item} reason={`Rated ${item.rating.toFixed(1)} from ${item.reviewCount} reviews`} dismiss={() => dismiss(item.id)} checkIn={dateOffset(7)} checkOut={dateOffset(8)} />)}</div> : <EmptyState title="No reviewed stays available for these dates" description="Try a different stay date in hotel search." actionText="Search stays" onAction={() => router.push('/hotels/search')} />}
    </section>
    <section aria-labelledby="lowest-stays-title">
      <div className="mb-5"><h2 id="lowest-stays-title" className="font-display text-2xl font-bold sm:text-3xl">Lowest available prices</h2><p className="mt-2 text-sm text-muted">Lowest room prices returned by the searches above. No discount or savings claim is inferred.</p></div>
      {!loading && lowest.length > 0 && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{lowest.map((item) => <StayCard key={`lowest:${item.id}`} item={item} reason="Lowest returned nightly price in the sampled destinations" dismiss={() => dismiss(`lowest:${item.id}`)} checkIn={dateOffset(7)} checkOut={dateOffset(8)} />)}</div>}
      {!loading && lowest.length === 0 && <p className="text-sm text-muted">No available prices were returned for the sampled destinations and date.</p>}
    </section>
    {user?.role === 'Registered User' && personalCity && <section aria-labelledby="for-you-title"><h2 id="for-you-title" className="font-display text-2xl font-bold">Recommended for you</h2><p className="mt-2 text-sm text-muted">Based on a destination in your own saved itinerary.</p><div className="mt-4 max-w-md">{displayDestination(personalCity, 'In your saved itinerary', `personal:${personalCity.cityId}`, `You added ${personalCity.cityName} to one of your own itineraries.`)}</div></section>}
  </div>;
}

function StayCard({ item, reason, dismiss, checkIn, checkOut }: { item: Stay; reason: string; dismiss: () => void; checkIn: string; checkOut: string }) {
  const price = formatMinorUnits(item.price, item.currency);
  return <Card className="relative h-full"><button type="button" aria-label={`Dismiss ${item.name} recommendation`} onClick={dismiss} className="absolute right-2 top-2 grid size-11 place-items-center rounded-full text-muted hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">×</button><p className="text-xs font-semibold uppercase tracking-wide text-brand">{item.cityName} · {item.countryName}</p><h3 className="mt-2 pr-10 font-display text-xl font-bold">{item.name}</h3><p className="mt-2 text-sm font-medium">★ {item.rating.toFixed(1)} <span className="font-normal text-muted">({item.reviewCount} reviews)</span></p><p className="mt-2 text-lg font-bold">{price}<span className="text-sm font-normal text-muted"> / night</span></p><p className="mt-1 text-sm text-muted">{reason}</p><details className="mt-3 text-xs text-muted"><summary className="min-h-11 cursor-pointer content-center font-semibold">Why am I seeing this?</summary><p>We checked this listing and its room price for {checkIn} to {checkOut}; the hotel has a current review score.</p></details><Link className="mt-2 inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline" href={`/hotels/${encodeURIComponent(item.id)}?checkIn=${checkIn}&checkOut=${checkOut}`}>View stay</Link></Card>;
}

function RecommendationSkeleton() {
  return <div role="status" aria-label="Loading recommendations" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((item) => <Card key={item}><Skeleton className="h-4 w-24" /><Skeleton className="mt-4 h-7 w-2/3" /><Skeleton className="mt-3 h-4 w-4/5" /></Card>)}</div>;
}

function dateOffset(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
