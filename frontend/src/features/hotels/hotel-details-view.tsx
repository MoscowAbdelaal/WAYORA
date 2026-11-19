import Link from 'next/link';
import { Card } from '../../components/ui/card';
import { describeCancellationTiers, formatRating, formatStayDate } from '../../lib/utils/hotel-format';
import type { HotelDetails } from '../../types/hotels';

/** Presentational hotel details (HTL-02). Renders only values returned by GET /api/hotels/:id. */
export function HotelDetailsView({
  hotel,
  dateError,
}: {
  hotel: HotelDetails;
  dateError?: string;
}) {
  const stay = hotel.roomAvailability;
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <nav aria-label="Breadcrumb">
        <Link href="/" className="inline-flex items-center text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">
          ← Back to home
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
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{review.rating} out of 5</p>
                <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{review.text}</p>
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
        <form method="get" className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex flex-1 flex-col gap-1 text-sm text-zinc-700 dark:text-zinc-300">
            Check-in date
            <input
              type="date"
              name="checkIn"
              defaultValue={stay.checkIn ?? ''}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </label>
          <label className="flex flex-1 flex-col gap-1 text-sm text-zinc-700 dark:text-zinc-300">
            Check-out date
            <input
              type="date"
              name="checkOut"
              defaultValue={stay.checkOut ?? ''}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </label>
          <button
            type="submit"
            className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Show rooms
          </button>
        </form>
        {dateError && (
          <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">
            {dateError}
          </p>
        )}
        <div className="mt-4">
          <RoomResults hotel={hotel} />
        </div>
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
          {/* Photos are served by the media service from configurable hosts, so a plain img is used instead of next/image. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.url} alt={`${name} photo`} className="h-36 w-full rounded-lg object-cover" />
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

function RoomResults({ hotel }: { hotel: HotelDetails }) {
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

function roomSummary(room: NonNullable<HotelDetails['roomAvailability']['rooms']>[number]): string {
  const parts = [
    room.type,
    room.beds !== undefined ? `${room.beds} ${room.beds === 1 ? 'bed' : 'beds'}` : undefined,
    room.maxOccupancy !== undefined ? `up to ${room.maxOccupancy} guests` : undefined,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'Available for the full stay';
}
