import Link from 'next/link';
import Image from 'next/image';
import { Card } from '../../components/ui/card';
import { TextField } from '../../components/ui/text-field';
import { hotelReservationHref, type HotelSearchValues } from '../../lib/hotels/search-query';
import { describeCancellationTiers, formatRating, formatStayDate } from '../../lib/utils/hotel-format';
import type { DatedStayRooms, HotelDetails } from '../../types/hotels';
import { ReportableContentAction } from '../reports/reportable-content-action';

/** Presentational hotel details. Room prices for a stay come from the dated availability response. */
export function HotelDetailsView({
  hotel,
  dateError,
  dateFieldErrors,
  stayRooms,
  stayRoomError,
  searchHref,
  criteria,
}: {
  hotel: HotelDetails;
  dateError?: string;
  dateFieldErrors?: Record<string, string>;
  /** Set only after a dated availability request. Rooms outside that response are not shown as free. */
  stayRooms?: DatedStayRooms;
  stayRoomError?: string;
  searchHref?: string;
  criteria?: HotelSearchValues;
}) {
  const stay = hotel.roomAvailability;
  const preserved = criteria ?? null;
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <nav aria-label="Breadcrumb">
        <Link href={searchHref ?? '/'} className="inline-flex items-center text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">
          {searchHref ? '← Back to search results' : '← Back to home'}
        </Link>
      </nav>

      <header>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          {hotel.city.name}, {hotel.country.name}
        </p>
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">{hotel.name}</h1>
        <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300" aria-label={`${hotel.starClassification} out of 5 stars`}>
          {hotel.starClassification}-star hotel
        </p>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{hotel.address}</p>
      </header>

      <PhotoGallery photos={hotel.photos} name={hotel.name} />

      <Card title="About">
        {hotel.description ? (
          <p className="text-sm text-zinc-700 dark:text-zinc-300">{hotel.description}</p>
        ) : (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">No description has been added yet.</p>
        )}
      </Card>

      <Card title="Amenities">
        {hotel.amenities.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {hotel.amenities.map((amenity) => (
              <li key={amenity} className="rounded-full bg-zinc-100 px-3 py-1 text-sm text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100">
                {amenity}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">No amenities have been listed yet.</p>
        )}
      </Card>

      <Card title="Check-in and check-out">
        <dl className="grid gap-4 sm:grid-cols-2">
          <TimeItem label="Check-in" value={hotel.checkInTime} />
          <TimeItem label="Check-out" value={hotel.checkOutTime} />
        </dl>
      </Card>

      <Card title="Cancellation policy">
        {hotel.cancellationPolicy.configured && hotel.cancellationPolicy.tiers.length > 0 ? (
          <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-700 dark:text-zinc-300">
            {describeCancellationTiers(hotel.cancellationPolicy.tiers).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-700 dark:text-zinc-300">This hotel has not set a cancellation policy yet.</p>
        )}
      </Card>

      <Card title="Reviews" subtitle={formatRating(hotel)}>
        {hotel.reviews.length > 0 ? (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {hotel.reviews.map((review) => (
              <li key={review.id} className="py-4">
                {review.authorName && (
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{review.authorName}</p>
                )}
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{review.rating} out of 5</p>
                <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{review.text}</p>
                {review.reply?.text && (
                  <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">Hotel reply: {review.reply.text}</p>
                )}
                <div className="mt-3">
                  <ReportableContentAction contentType="review" contentId={review.id} returnPath={`/hotels/${encodeURIComponent(hotel.id)}`} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">No reviews have been written yet.</p>
        )}
        {hotel.reviewCount > hotel.reviews.length && (
          <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
            Showing the latest {hotel.reviews.length} of {hotel.reviewCount} reviews.
          </p>
        )}
      </Card>

      <Card title="Available rooms" subtitle="Rooms are listed only when they are free for every night of the stay.">
        <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {preserved &&
            (Object.keys(preserved) as Array<keyof HotelSearchValues>)
              .filter((key) => key !== 'checkIn' && key !== 'checkOut' && key !== 'guests' && key !== 'rooms' && preserved[key])
              .map((key) => <input key={key} type="hidden" name={key} value={preserved[key]} />)}
          <TextField
            id="hotel-check-in"
            label="Check-in date"
            type="date"
            name="checkIn"
            defaultValue={stayRooms?.checkIn ?? stay.checkIn ?? preserved?.checkIn ?? ''}
            required
            error={dateFieldErrors?.checkIn}
          />
          <TextField
            id="hotel-check-out"
            label="Check-out date"
            type="date"
            name="checkOut"
            defaultValue={stayRooms?.checkOut ?? stay.checkOut ?? preserved?.checkOut ?? ''}
            required
            error={dateFieldErrors?.checkOut}
          />
          <TextField id="hotel-guests" label="Guests" type="number" name="guests" min={1} defaultValue={preserved?.guests ?? ''} />
          <TextField id="hotel-rooms" label="Rooms" type="number" name="rooms" min={1} defaultValue={preserved?.rooms ?? ''} hint="Kept for the reservation step." />
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center justify-self-end rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 sm:col-span-2 lg:col-span-4"
          >
            Show rooms
          </button>
        </form>
        {dateError && !Object.keys(dateFieldErrors ?? {}).length && (
          <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">
            {dateError}
          </p>
        )}
        {stayRoomError && (
          <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">
            {stayRoomError} Rooms are not listed as available for these dates.
          </p>
        )}
        {!stayRoomError && (
          <div className="mt-4">
            <RoomResults hotel={hotel} stayRooms={stayRooms} hotelId={hotel.id} guests={preserved?.guests} roomsRequested={preserved?.rooms} />
          </div>
        )}
      </Card>
    </div>
  );
}

function PhotoGallery({ photos, name }: { photos: HotelDetails['photos']; name: string }) {
  if (photos.length === 0) {
    return <p className="text-sm text-zinc-500 dark:text-zinc-400">No photos have been added yet.</p>;
  }
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {photos.map((photo) => (
        <li key={photo.assetId}>
          <Image src={photo.url} alt={`${name} photo`} width={640} height={360} unoptimized className="aspect-[16/9] w-full rounded-control object-cover" />
        </li>
      ))}
    </ul>
  );
}

function TimeItem({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{label}</dt>
      <dd className="text-lg font-medium text-zinc-900 dark:text-zinc-50">{value ?? 'Not set yet'}</dd>
    </div>
  );
}

function RoomResults({
  hotel,
  stayRooms,
  hotelId,
  guests,
  roomsRequested,
}: {
  hotel: HotelDetails;
  stayRooms?: DatedStayRooms;
  hotelId: string;
  guests?: string;
  roomsRequested?: string;
}) {
  if (stayRooms) {
    return <DatedRooms stay={stayRooms} hotelId={hotelId} guests={guests} roomsRequested={roomsRequested} />;
  }
  const availability = hotel.roomAvailability;
  if (availability.status === 'dates-required') {
    return (
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        Add check-in and check-out dates to see rooms available for the whole stay.
      </p>
    );
  }
  if (availability.status === 'unavailable') {
    return (
      <p className="text-sm text-zinc-700 dark:text-zinc-300">
        Room availability is not connected yet, so rooms cannot be listed for {formatStayDate(availability.checkIn ?? '')} to{' '}
        {formatStayDate(availability.checkOut ?? '')}.
      </p>
    );
  }
  const rooms = availability.rooms ?? [];
  if (rooms.length === 0) {
    return (
      <p className="text-sm text-zinc-700 dark:text-zinc-300">
        No rooms are available for the full stay from {formatStayDate(availability.checkIn ?? '')} to{' '}
        {formatStayDate(availability.checkOut ?? '')}.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
      {rooms.map((room) => (
        <li key={room.id} className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium text-zinc-900 dark:text-zinc-100">{room.name}</p>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">{roomSummary(room)}</p>
          </div>
          {room.price !== undefined && room.currency && (
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {room.price} {room.currency} per night
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

function DatedRooms({
  stay,
  hotelId,
  guests,
  roomsRequested,
}: {
  stay: DatedStayRooms;
  hotelId: string;
  guests?: string;
  roomsRequested?: string;
}) {
  if (stay.rooms.length === 0) {
    return (
      <p className="text-sm text-zinc-700 dark:text-zinc-300">
        No rooms are available for the full stay from {formatStayDate(stay.checkIn)} to {formatStayDate(stay.checkOut)}.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-600 dark:text-zinc-300">
        {stay.nights} {stay.nights === 1 ? 'night' : 'nights'}. Prices are the nightly amounts returned for this stay. This page does not hold a room.
      </p>
      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {stay.rooms.map((room) => (
          <li key={room.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium text-zinc-900 dark:text-zinc-100">{room.name}</p>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {room.type} · {room.beds} {room.beds === 1 ? 'bed' : 'beds'} · up to {room.maxOccupancy} guests
              </p>
            </div>
            <div className="text-sm">
              <p className="font-medium text-zinc-900 dark:text-zinc-100">{room.pricePerNight} {room.currency} per night</p>
              <p className="text-zinc-500 dark:text-zinc-400">{room.totalStayPrice} {room.currency} for the stay</p>
              <Link
                href={hotelReservationHref({ hotelId, roomId: room.id, checkIn: stay.checkIn, checkOut: stay.checkOut, guests, rooms: roomsRequested })}
                className="mt-1 inline-flex font-medium text-blue-600 underline dark:text-blue-400"
              >
                Continue to reservation
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function roomSummary(room: NonNullable<HotelDetails['roomAvailability']['rooms']>[number]): string {
  const parts = [
    room.type,
    room.beds !== undefined ? `${room.beds} ${room.beds === 1 ? 'bed' : 'beds'}` : undefined,
    room.maxOccupancy !== undefined ? `up to ${room.maxOccupancy} guests` : undefined,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'Available for the full stay';
}
