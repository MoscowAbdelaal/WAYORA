'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { StatusBadge } from '../../components/ui/status-badge';
import { confirmAction } from '../../components/ui/confirm-action';
import { Skeleton } from '../../components/ui/skeleton';
import { PaginationControls } from '../blog/pagination-controls';
import { TextField } from '../../components/ui/text-field';
import { CityPicker, CountryPicker, RoomTypeSelect } from '../../components/ui/reference-pickers';
import { getReferenceCatalog } from '../../lib/api/reference-data';
import { apiErrorText } from '../../lib/api/errors';
import { apiFieldErrors } from '../../lib/api/field-errors';
import {
  addRoomPeriod,
  blockRoomDates,
  createManagedRoom,
  deactivateManagedRoom,
  deleteManagedRoom,
  getManagedHotel,
  getRoomDateStatus,
  getRoomPlan,
  listManagedRooms,
  setHotelTimes,
  setHotelCancellationTiers,
  updateHotelProfile,
  updateManagedRoom,
} from '../../lib/api/hotel-management';
import { formatMinorUnits } from '../../lib/utils/flight-format';
import { describeCancellationTiers } from '../../lib/utils/hotel-format';
import type { HotelDetails, ManagedHotelRoom, RoomAvailabilityPlan, RoomDateStatus } from '../../types/hotels';
import type { ReferenceCatalog } from '../../types/reference-data';

const ROOMS_PER_PAGE = 10;

/** Assigned-hotel editor. The hotel id comes from the signed-in account, never from the address. */
export function HotelManager({ hotelId }: { hotelId: string }) {
  const [hotel, setHotel] = useState<HotelDetails | null>(null);
  const [catalog, setCatalog] = useState<ReferenceCatalog>();
  const [profileCityId, setProfileCityId] = useState('');
  const [profileCountryCode, setProfileCountryCode] = useState('');
  const [rooms, setRooms] = useState<ManagedHotelRoom[]>([]);
  const [roomPage, setRoomPage] = useState(1);
  const [plans, setPlans] = useState<Record<string, RoomAvailabilityPlan>>({});
  const [dateStatus, setDateStatus] = useState<RoomDateStatus[] | null>(null);
  const [dateStatusPage, setDateStatusPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [catalogError, setCatalogError] = useState('');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; title: string; body: string } | null>(null);
  const [formFieldErrors, setFormFieldErrors] = useState<Record<string, Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const [roomTypeChoice, setRoomTypeChoice] = useState('');
  const [newRoomType, setNewRoomType] = useState('');
  const [cancellationTiers, setCancellationTiers] = useState<Array<{ daysBeforeCheckIn: string; refundPercentage: string }>>([]);

  const totalRoomPages = Math.max(1, Math.ceil(rooms.length / ROOMS_PER_PAGE));
  const currentRoomPage = Math.min(roomPage, totalRoomPages);
  const visibleRooms = rooms.slice((currentRoomPage - 1) * ROOMS_PER_PAGE, currentRoomPage * ROOMS_PER_PAGE);
  const totalDateStatusPages = Math.max(1, Math.ceil((dateStatus?.length ?? 0) / ROOMS_PER_PAGE));
  const currentDateStatusPage = Math.min(dateStatusPage, totalDateStatusPages);
  const visibleDateStatus = dateStatus?.slice((currentDateStatusPage - 1) * ROOMS_PER_PAGE, currentDateStatusPage * ROOMS_PER_PAGE);

  async function refresh() {
    const [nextHotel, nextRooms] = await Promise.all([getManagedHotel(hotelId), listManagedRooms(hotelId)]);
    setHotel(nextHotel);
    setProfileCityId(nextHotel.city.city_id);
    setProfileCountryCode(nextHotel.country.code);
    setRooms(nextRooms);
    setCancellationTiers(nextHotel.cancellationPolicy.tiers.map((tier) => ({
      daysBeforeCheckIn: String(tier.daysBeforeCheckIn),
      refundPercentage: String(tier.refundPercentage),
    })));
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    (async () => {
      try {
        const [nextHotel, nextRooms] = await Promise.all([getManagedHotel(hotelId), listManagedRooms(hotelId)]);
        if (!cancelled) {
          setHotel(nextHotel);
          setProfileCityId(nextHotel.city.city_id);
          setProfileCountryCode(nextHotel.country.code);
          setRooms(nextRooms);
          setCancellationTiers(nextHotel.cancellationPolicy.tiers.map((tier) => ({
            daysBeforeCheckIn: String(tier.daysBeforeCheckIn),
            refundPercentage: String(tier.refundPercentage),
          })));
        }
      } catch (error) {
        if (!cancelled) setLoadError(apiErrorText(error));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hotelId, loadAttempt]);

  useEffect(() => {
    let active = true;
    getReferenceCatalog().then((value) => { if (active) { setCatalog(value); setCatalogError(''); } }).catch(() => { if (active) setCatalogError('City and country choices are unavailable right now.'); });
    return () => { active = false; };
  }, []);

  async function run(action: () => Promise<unknown>, success: string, formKey?: string) {
    setBusy(true);
    setNotice(null);
    if (formKey) setFormFieldErrors((current) => ({ ...current, [formKey]: {} }));
    try {
      await action();
      await refresh();
      setNotice({ tone: 'success', title: success, body: 'The hotel service accepted the change.' });
    } catch (error) {
      if (formKey) setFormFieldErrors((current) => ({ ...current, [formKey]: apiFieldErrors(error) }));
      setNotice({ tone: 'error', title: 'The hotel service rejected this change', body: apiErrorText(error) });
    } finally {
      setBusy(false);
    }
  }

  function retryCatalog() {
    setCatalogError('');
    getReferenceCatalog().then((value) => { setCatalog(value); setCatalogError(''); })
      .catch(() => setCatalogError('City and country choices are still unavailable. Check your connection and retry.'));
  }

  if (loading) return <Container className="space-y-6 py-8" role="status" aria-label="Loading hotel management"><span className="sr-only">Loading your hotel…</span><Skeleton className="h-9 w-64" /><Card><Skeleton className="h-5 w-40" /><div className="mt-5 grid gap-4 sm:grid-cols-2">{[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-12" />)}</div><Skeleton className="mt-5 h-11 w-32" /></Card><Card><Skeleton className="h-5 w-32" /><div className="mt-5 grid gap-4 sm:grid-cols-3">{[0, 1, 2].map((item) => <Skeleton key={item} className="h-12" />)}</div></Card></Container>;
  if (loadError || !hotel) {
    return (
      <Container className="py-8">
        <FeedbackMessage tone="error" title="Your hotel could not be loaded" action={<Button variant="outline" onClick={() => setLoadAttempt((value) => value + 1)}>Try again</Button>}>
          {loadError ?? 'The assigned hotel could not be loaded.'} Your changes have not been applied. Check your connection and retry; access is still checked by the hotel service.
        </FeedbackMessage>
      </Container>
    );
  }

  return (
    <Container className="space-y-6 py-8">
      <PageHeader
        title={hotel.name}
        description={`${hotel.city.name}, ${hotel.country.name}. You can change only the hotel assigned to your account.`}
      />
      {notice && <FeedbackMessage tone={notice.tone} title={notice.title}>{notice.body}</FeedbackMessage>}
      {catalogError && <FeedbackMessage tone="error" title="Location options could not be loaded" action={<Button variant="outline" onClick={retryCatalog}>Retry locations</Button>}>{catalogError} You can keep editing other hotel details.</FeedbackMessage>}

      <Card title="Property profile" subtitle="Leave a field blank to keep its current value. A new photo set replaces the current photos.">
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => void saveProfile(event)}>
          <TextField id="profile-name" name="name" label="Name" placeholder={hotel.name} error={formFieldErrors.profile?.name} />
          <TextField id="profile-address" name="address" label="Address" placeholder={hotel.address} error={formFieldErrors.profile?.address} />
          {catalog ? <><CountryPicker id="profile-country" name="countryCode" label="Country" catalog={catalog} value={profileCountryCode} onChange={(value) => { setProfileCountryCode(value); setProfileCityId(''); }} error={formFieldErrors.profile?.countryCode} /><CityPicker id="profile-city" name="cityId" label="City" catalog={catalog} countryCode={profileCountryCode} value={profileCityId} onChange={setProfileCityId} error={formFieldErrors.profile?.cityId} /></> : <p role="status" className="text-sm text-muted">Loading city and country options…</p>}
          <TextField id="profile-stars" name="starClassification" label="Star classification" type="number" min={1} max={5} placeholder={String(hotel.starClassification)} error={formFieldErrors.profile?.starClassification} />
          <TextField id="profile-amenities" name="amenities" label="Amenities" placeholder={hotel.amenities.join(', ')} hint="Comma-separated. Sending a list replaces the current amenities." error={formFieldErrors.profile?.amenities} />
          <label className="flex flex-col gap-1.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 sm:col-span-2">
            Description
            <textarea name="description" rows={3} placeholder={hotel.description} aria-invalid={formFieldErrors.profile?.description ? true : undefined} aria-describedby={formFieldErrors.profile?.description ? 'hotel-description-error' : undefined} className="rounded-lg border border-zinc-300 bg-surface px-3 py-2 font-normal text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            {formFieldErrors.profile?.description && <span id="hotel-description-error" role="alert">{formFieldErrors.profile.description}</span>}
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 sm:col-span-2">
            Photos
            <input name="files" type="file" accept="image/jpeg,image/png,image/webp" multiple aria-invalid={formFieldErrors.profile?.files ? true : undefined} aria-describedby={formFieldErrors.profile?.files ? 'hotel-files-error' : undefined} className="text-sm font-normal" />
            {formFieldErrors.profile?.files && <span id="hotel-files-error" role="alert">{formFieldErrors.profile.files}</span>}
          </label>
          <div className="sm:col-span-2 flex justify-end"><Button type="submit" isLoading={busy}>Save profile</Button></div>
        </form>
      </Card>

      <Card title="Check-in and check-out" subtitle="Local clock times. Both times are saved together.">
        <dl className="mb-4 grid gap-4 sm:grid-cols-2">
          <div><dt className="text-xs uppercase tracking-wide text-zinc-500">Current check-in</dt><dd className="text-lg font-medium">{hotel.checkInTime ?? 'Not set yet'}</dd></div>
          <div><dt className="text-xs uppercase tracking-wide text-zinc-500">Current check-out</dt><dd className="text-lg font-medium">{hotel.checkOutTime ?? 'Not set yet'}</dd></div>
        </dl>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => void saveTimes(event)}>
          <TextField id="check-in-time" name="checkInTime" label="Check-in time" type="time" defaultValue={hotel.checkInTime ?? ''} required error={formFieldErrors.times?.checkInTime} />
          <TextField id="check-out-time" name="checkOutTime" label="Check-out time" type="time" defaultValue={hotel.checkOutTime ?? ''} required error={formFieldErrors.times?.checkOutTime} />
          <div className="sm:col-span-2 flex justify-end"><Button type="submit" isLoading={busy}>Save times</Button></div>
        </form>
        <div className="mt-4 text-sm text-zinc-600 dark:text-zinc-300">
          {hotel.cancellationPolicy.configured && hotel.cancellationPolicy.tiers.length > 0 ? (
            <ul className="list-disc space-y-1 pl-5">
              {describeCancellationTiers(hotel.cancellationPolicy.tiers).map((line) => <li key={line}>{line}</li>)}
            </ul>
          ) : (
            <p>This hotel has not set a cancellation policy yet.</p>
          )}
        </div>
        <form className="mt-6 space-y-4 border-t border-zinc-200 pt-5 dark:border-zinc-800" onSubmit={(event) => void saveCancellationTiers(event)}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-medium">Cancellation refunds</h3>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">Set the refund percentage by how many days remain before check-in. The highest matching threshold applies.</p>
            </div>
            <Button type="button" variant="outline" onClick={() => setCancellationTiers((current) => [...current, { daysBeforeCheckIn: '', refundPercentage: '' }])}>Add refund tier</Button>
          </div>
          {cancellationTiers.length === 0 ? (
            <p className="text-sm text-zinc-600 dark:text-zinc-300">No tiers means cancellations receive a 0% refund. Add a tier to configure refunds.</p>
          ) : (
            <div className="space-y-3">
              {cancellationTiers.map((tier, index) => (
                <div className="grid gap-3 rounded-lg border border-zinc-200 p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end dark:border-zinc-800" key={`tier-${index}`}>
                  <TextField id={`hotel-refund-days-${index}`} label="Days before check-in" type="number" min={0} step={1} value={tier.daysBeforeCheckIn} onChange={(event) => setCancellationTiers((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, daysBeforeCheckIn: event.target.value } : item))} required error={formFieldErrors.cancellation?.[`tiers.${index}.daysBeforeCheckIn`]} />
                  <TextField id={`hotel-refund-percent-${index}`} label="Refund percentage" type="number" min={0} max={100} step="any" value={tier.refundPercentage} onChange={(event) => setCancellationTiers((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, refundPercentage: event.target.value } : item))} required hint="From 0 to 100. Decimals are allowed." error={formFieldErrors.cancellation?.[`tiers.${index}.refundPercentage`]} />
                  <Button type="button" variant="outline" onClick={() => setCancellationTiers((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Remove tier</Button>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-end"><Button type="submit" isLoading={busy}>Save cancellation policy</Button></div>
        </form>
      </Card>

      <Card title="Rooms" subtitle="New rooms start without bookable dates until you add an availability period.">
        <form className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(event) => void saveRoom(event)}>
          <TextField id="room-name" name="name" label="Room name" required error={formFieldErrors.roomCreate?.name} />
          <RoomTypeSelect id="room-type" label="Type" options={rooms.map((room) => room.type)} value={roomTypeChoice} onChange={setRoomTypeChoice} name={roomTypeChoice === '__new__' ? undefined : 'type'} allowNew error={formFieldErrors.roomCreate?.type} />
          {roomTypeChoice === '__new__' && <TextField id="room-type-custom" name="type" label="New room type" value={newRoomType} onChange={(event) => setNewRoomType(event.target.value)} required hint="The room type list is based on this hotel's existing rooms; the backend does not define a fixed taxonomy." error={formFieldErrors.roomCreate?.type} />}
          <TextField id="room-beds" name="beds" label="Beds" type="number" min={1} required error={formFieldErrors.roomCreate?.beds} />
          <TextField id="room-occupancy" name="maxOccupancy" label="Maximum guests" type="number" min={1} required error={formFieldErrors.roomCreate?.maxOccupancy} />
          <TextField id="room-price" name="pricePerNight" label="Nightly price" type="number" min={1} required hint="Minor units." error={formFieldErrors.roomCreate?.pricePerNight} />
          <div className="flex items-end justify-end lg:col-span-3"><Button type="submit" isLoading={busy}>Add room</Button></div>
        </form>
        {rooms.length === 0 ? (
          <p className="text-sm text-zinc-500">No rooms have been created yet.</p>
        ) : (
          <>
          <ul className="space-y-6">
            {visibleRooms.map((room) => (
              <li key={room.id} className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium">{room.name}</p>
                    <p className="text-sm text-zinc-500">{room.type} · {room.beds} beds · up to {room.maxOccupancy} guests · {formatMinorUnits(room.pricePerNight, room.currency)} per night</p>
                  </div>
                  <StatusBadge status={room.status} />
                </div>
                <form className="grid gap-3 sm:grid-cols-4 sm:items-end" onSubmit={(event) => void saveRoomEdit(event, room.id)}>
                  <TextField id={`beds-${room.id}`} name="beds" label="Beds" type="number" min={1} error={formFieldErrors[`roomEdit:${room.id}`]?.beds} />
                  <TextField id={`occupancy-${room.id}`} name="maxOccupancy" label="Maximum guests" type="number" min={1} error={formFieldErrors[`roomEdit:${room.id}`]?.maxOccupancy} />
                  <TextField id={`price-${room.id}`} name="pricePerNight" label="Nightly price" type="number" min={1} error={formFieldErrors[`roomEdit:${room.id}`]?.pricePerNight} />
                  <Button type="submit" variant="outline" isLoading={busy} className="justify-self-end">Save room</Button>
                </form>
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => void savePeriod(event, room.id, 'available')}>
                    <p className="sm:col-span-2 text-sm font-medium">Bookable period</p>
                    <TextField id={`avail-start-${room.id}`} name="startDate" label="Start" type="date" required error={formFieldErrors[`period:${room.id}:available`]?.startDate} />
                    <TextField id={`avail-end-${room.id}`} name="endDate" label="End" type="date" required hint="End date is not included." error={formFieldErrors[`period:${room.id}:available`]?.endDate} />
                    <div className="sm:col-span-2 flex justify-end"><Button type="submit" variant="secondary" isLoading={busy}>Add period</Button></div>
                  </form>
                  <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => void savePeriod(event, room.id, 'blocked')}>
                    <p className="sm:col-span-2 text-sm font-medium">Blocked dates</p>
                    <TextField id={`block-start-${room.id}`} name="startDate" label="Start" type="date" required error={formFieldErrors[`period:${room.id}:blocked`]?.startDate} />
                    <TextField id={`block-end-${room.id}`} name="endDate" label="End" type="date" required hint="End date is not included." error={formFieldErrors[`period:${room.id}:blocked`]?.endDate} />
                    <div className="sm:col-span-2 flex justify-end"><Button type="submit" variant="secondary" isLoading={busy}>Block dates</Button></div>
                  </form>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={() => void showPlan(room.id)}>Show periods</Button>
                  <Button type="button" variant="outline" onClick={() => void deactivate(room)}>Deactivate</Button>
                  <Button type="button" variant="danger" onClick={() => void remove(room)}>Delete</Button>
                </div>
                {plans[room.id] && <PeriodList plan={plans[room.id]} />}
              </li>
            ))}
          </ul>
          <PaginationControls page={currentRoomPage} totalPages={totalRoomPages} total={rooms.length} itemLabel="hotel rooms" onPageChange={setRoomPage} />
          </>
        )}
      </Card>

      <Card title="Room status by date" subtitle="The end date is not included. Status is Available, Booked, or Blocked for that range.">
        <form className="grid gap-4 sm:grid-cols-3 sm:items-end" onSubmit={(event) => void lookupStatus(event)}>
          <TextField id="status-start" name="startDate" label="Start" type="date" required error={formFieldErrors.status?.startDate} />
          <TextField id="status-end" name="endDate" label="End" type="date" required error={formFieldErrors.status?.endDate} />
          <div className="sm:col-span-3 flex justify-end"><Button type="submit" isLoading={busy}>Show status</Button></div>
        </form>
        {dateStatus && (
          <>
          <ul className="mt-4 divide-y divide-zinc-200 dark:divide-zinc-800">
            {dateStatus.length === 0 && <li className="py-3 text-sm text-zinc-500">No rooms were returned for this range.</li>}
            {visibleDateStatus?.map((row) => (
              <li key={row.roomId} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span>{row.roomName}</span>
                <span>{row.status}{row.reservationReference ? ` · ${row.reservationReference}` : ''}</span>
              </li>
            ))}
          </ul>
          {dateStatus.length > 0 && <PaginationControls page={currentDateStatusPage} totalPages={totalDateStatusPages} total={dateStatus.length} itemLabel="room status results" onPageChange={setDateStatusPage} />}
          </>
        )}
      </Card>
    </Container>
  );

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = new FormData();
    ['name', 'address', 'cityId', 'countryCode', 'description', 'starClassification'].forEach((key) => {
      const value = String(form.get(key) ?? '').trim();
      if (value) body.append(key, value);
    });
    const amenities = String(form.get('amenities') ?? '').trim();
    if (amenities) {
      body.append('amenities', JSON.stringify(amenities.split(',').map((item) => item.trim()).filter(Boolean)));
    }
    form.getAll('files').forEach((file) => {
      if (file instanceof File && file.size > 0) body.append('files', file);
    });
    if ([...body.keys()].length === 0) {
      setNotice({ tone: 'error', title: 'Add a change', body: 'Enter at least one profile field or choose a photo.' });
      return;
    }
    await run(() => updateHotelProfile(hotelId, body), 'Hotel profile saved.', 'profile');
  }

  async function saveTimes(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await run(
      () => setHotelTimes(hotelId, { checkInTime: String(form.get('checkInTime')), checkOutTime: String(form.get('checkOutTime')) }),
      'Check-in and check-out times saved.',
      'times',
    );
  }

  async function saveCancellationTiers(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = cancellationTiers.map((tier) => ({
      daysBeforeCheckIn: Number(tier.daysBeforeCheckIn),
      refundPercentage: Number(tier.refundPercentage),
    }));
    const thresholds = parsed.map((tier) => tier.daysBeforeCheckIn);
    if (parsed.some((tier) => !Number.isInteger(tier.daysBeforeCheckIn) || tier.daysBeforeCheckIn < 0 || !Number.isFinite(tier.refundPercentage) || tier.refundPercentage < 0 || tier.refundPercentage > 100)) {
      setFormFieldErrors({ cancellation: Object.fromEntries(parsed.flatMap((tier, index) => [
        ...(!Number.isInteger(tier.daysBeforeCheckIn) || tier.daysBeforeCheckIn < 0 ? [[`tiers.${index}.daysBeforeCheckIn`, 'Enter a whole number of zero or more days.']] : []),
        ...(!Number.isFinite(tier.refundPercentage) || tier.refundPercentage < 0 || tier.refundPercentage > 100 ? [[`tiers.${index}.refundPercentage`, 'Enter a percentage from 0 to 100.']] : []),
      ])) });
      setNotice({ tone: 'error', title: 'Check the cancellation tiers', body: 'Days must be whole numbers of at least 0. Refund percentages must be from 0 to 100.' });
      return;
    }
    if (new Set(thresholds).size !== thresholds.length) {
      const duplicates = thresholds.map((value, index) => thresholds.indexOf(value) !== index || thresholds.lastIndexOf(value) !== index ? [`tiers.${index}.daysBeforeCheckIn`, 'Each threshold must be unique.'] : null).filter((item): item is [string, string] => item !== null);
      setFormFieldErrors({ cancellation: Object.fromEntries(duplicates) });
      setNotice({ tone: 'error', title: 'Check the cancellation tiers', body: 'Each days-before-check-in threshold must be unique.' });
      return;
    }
    await run(() => setHotelCancellationTiers(hotelId, parsed), 'Cancellation policy saved.', 'cancellation');
  }

  async function saveRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const formElement = event.currentTarget;
    const room = {
      name: String(form.get('name') ?? '').trim(),
      type: String(form.get('type') ?? '').trim(),
      beds: Number(form.get('beds')),
      maxOccupancy: Number(form.get('maxOccupancy')),
      pricePerNight: Number(form.get('pricePerNight')),
    };
    if (!room.name || !room.type || !Number.isInteger(room.beds) || !Number.isInteger(room.maxOccupancy) || !Number.isInteger(room.pricePerNight)) {
      setFormFieldErrors({ roomCreate: Object.fromEntries([
        ...(!room.name ? [['name', 'Enter a room name.']] : []),
        ...(!room.type ? [['type', 'Choose a room type.']] : []),
        ...(!Number.isInteger(room.beds) || room.beds < 1 ? [['beds', 'Enter a whole number of at least 1.']] : []),
        ...(!Number.isInteger(room.maxOccupancy) || room.maxOccupancy < 1 ? [['maxOccupancy', 'Enter a whole number of at least 1.']] : []),
        ...(!Number.isInteger(room.pricePerNight) || room.pricePerNight < 1 ? [['pricePerNight', 'Enter a whole number of at least 1.']] : []),
      ]) });
      setNotice({ tone: 'error', title: 'Check the room', body: 'Name, type, and whole-number beds, guests, and price are required.' });
      return;
    }
    await run(async () => {
      await createManagedRoom(hotelId, room);
      formElement.reset();
      setRoomTypeChoice('');
      setNewRoomType('');
    }, 'Room created.', 'roomCreate');
  }

  async function saveRoomEdit(event: FormEvent<HTMLFormElement>, roomId: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const changes: { beds?: number; maxOccupancy?: number; pricePerNight?: number } = {};
    const fieldErrors: Record<string, string> = {};
    (['beds', 'maxOccupancy', 'pricePerNight'] as const).forEach((key) => {
      const raw = String(form.get(key) ?? '').trim();
      if (!raw) return;
      const value = Number(raw);
      if (!Number.isInteger(value) || value < 1) { fieldErrors[key] = 'Enter a whole number of at least 1.'; return; }
      changes[key] = value;
    });
    if (Object.keys(fieldErrors).length) {
      setFormFieldErrors({ [`roomEdit:${roomId}`]: fieldErrors });
      setNotice({ tone: 'error', title: 'Check the room changes', body: 'Correct the marked fields before saving.' });
      return;
    }
    if (Object.keys(changes).length === 0) {
      setNotice({ tone: 'error', title: 'Add a room change', body: 'Enter a whole number of at least 1 for beds, guests, or price.' });
      return;
    }
    await run(() => updateManagedRoom(hotelId, roomId, changes), 'Room updated.', `roomEdit:${roomId}`);
  }

  async function savePeriod(event: FormEvent<HTMLFormElement>, roomId: string, kind: 'available' | 'blocked') {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const period = { startDate: String(form.get('startDate') ?? ''), endDate: String(form.get('endDate') ?? '') };
    if (!period.startDate || !period.endDate || period.endDate <= period.startDate) {
      setFormFieldErrors({ [`period:${roomId}:${kind}`]: {
        ...(!period.startDate ? { startDate: 'Choose a start date.' } : {}),
        ...(!period.endDate ? { endDate: 'Choose an end date.' } : period.endDate <= period.startDate ? { endDate: 'The end date must be after the start date.' } : {}),
      } });
      setNotice({ tone: 'error', title: 'Check the dates', body: 'The end date must be after the start date. The end date is not included.' });
      return;
    }
    await run(async () => {
      const plan = kind === 'available' ? await addRoomPeriod(hotelId, roomId, period) : await blockRoomDates(hotelId, roomId, period);
      setPlans((current) => ({ ...current, [roomId]: plan }));
    }, kind === 'available' ? 'Bookable period added.' : 'Dates blocked.', `period:${roomId}:${kind}`);
  }

  async function showPlan(roomId: string) {
    setBusy(true);
    setNotice(null);
    try {
      const plan = await getRoomPlan(hotelId, roomId);
      setPlans((current) => ({ ...current, [roomId]: plan }));
    } catch (error) {
      setNotice({ tone: 'error', title: 'Periods could not be loaded', body: apiErrorText(error) });
    } finally {
      setBusy(false);
    }
  }

  async function deactivate(room: ManagedHotelRoom) {
    if (!await confirmAction({ title: `Deactivate ${room.name}?`, description: 'Guests will no longer see this room as available.', confirmLabel: 'Deactivate room' })) return;
    await run(() => deactivateManagedRoom(hotelId, room.id), 'Room deactivated.');
  }

  async function remove(room: ManagedHotelRoom) {
    if (!await confirmAction({ title: `Delete ${room.name}?`, description: 'This cannot be undone. A room with reservation history cannot be deleted.', confirmLabel: 'Delete room' })) return;
    await run(() => deleteManagedRoom(hotelId, room.id), 'Room deleted.');
  }

  async function lookupStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const range = { startDate: String(form.get('startDate') ?? ''), endDate: String(form.get('endDate') ?? '') };
    if (!range.startDate || !range.endDate || range.endDate <= range.startDate) {
      setFormFieldErrors({ status: {
        ...(!range.startDate ? { startDate: 'Choose a start date.' } : {}),
        ...(!range.endDate ? { endDate: 'Choose an end date.' } : range.endDate <= range.startDate ? { endDate: 'The end date must be after the start date.' } : {}),
      } });
      setNotice({ tone: 'error', title: 'Check the dates', body: 'The end date must be after the start date. The end date is not included.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    setDateStatusPage(1);
    setFormFieldErrors((current) => ({ ...current, status: {} }));
    try {
      const status = await getRoomDateStatus(hotelId, range);
      setDateStatus(status.rooms);
    } catch (error) {
      setFormFieldErrors((current) => ({ ...current, status: apiFieldErrors(error) }));
      setNotice({ tone: 'error', title: 'Room status could not be loaded', body: apiErrorText(error) });
    } finally {
      setBusy(false);
    }
  }
}

function PeriodList({ plan }: { plan: RoomAvailabilityPlan }) {
  return (
    <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
      <div>
        <p className="font-medium">Bookable</p>
        {plan.periods.length === 0 ? <p className="text-zinc-500">None</p> : plan.periods.map((period) => <p key={`${period.startDate}-${period.endDate}`}>{period.startDate} to {period.endDate}</p>)}
      </div>
      <div>
        <p className="font-medium">Blocked</p>
        {plan.blockedPeriods.length === 0 ? <p className="text-zinc-500">None</p> : plan.blockedPeriods.map((period) => <p key={`${period.startDate}-${period.endDate}`}>{period.startDate} to {period.endDate}</p>)}
      </div>
    </div>
  );
}
