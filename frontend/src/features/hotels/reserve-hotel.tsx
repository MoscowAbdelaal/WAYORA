"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { EmptyState } from "../../components/ui/empty-state";
import { Spinner } from "../../components/ui/spinner";
import { Combobox } from "../../components/ui/combobox";
import {
  createHotelReservation, type HotelReservationRequest, type RoomGuests, type StayDates,
} from "../../lib/api/hotel-reservations";
import { getAvailableRooms, hotelDetailsPath } from "../../lib/api/hotels";
import { hotelReservationHref } from "../../lib/hotels/search-query";
import { formatMinorUnits } from "../../lib/utils/flight-format";
import { reservationError, reservationPath, utcToday, validateStayDates } from "../../lib/utils/hotel-reservation";
import type { ApiError } from "../../types/api";
import { apiFieldErrors } from "../../lib/api/field-errors";
import type { DatedStayRooms, StayRoomOffer } from "../../types/hotels";
import { fieldStyle, ReservationAlert, ReservationPage, StaySummary, textLink } from "./reservation-ui";
import { TravelerAccess } from "./traveler-access";

type GuestsDraft = { adults: string; ages: string[] };
type Attempt = { key: string; request: HotelReservationRequest };
type ReviewedStay = { stay: DatedStayRooms; rooms: Array<StayRoomOffer & RoomGuests> };
type Lookup = { dates: StayDates; preferredRoom?: string };

type ReserveHotelProps = {
  hotelId: string;
  hotelName: string;
  initialDates: StayDates;
  preferredRoom?: string;
  requestedGuests?: string;
  requestedRooms?: string;
};

export function ReserveHotel(props: ReserveHotelProps) {
  const { hotelId, initialDates, preferredRoom, requestedGuests, requestedRooms } = props;
  const returnTo = hotelReservationHref({
    hotelId, ...initialDates, roomId: preferredRoom, guests: requestedGuests, rooms: requestedRooms,
  });
  return (
    <TravelerAccess returnTo={returnTo} requireVerifiedEmail>
      {(accountId) => (
        <ReservationForm
          key={`${accountId}/${returnTo}`} {...props}
          storageKey={`wayora.hotel.hold.${accountId}.${hotelId}`}
        />
      )}
    </TravelerAccess>
  );
}

function ReservationForm({
  hotelId, hotelName, initialDates, preferredRoom, requestedGuests, requestedRooms, storageKey,
}: ReserveHotelProps & { storageKey: string }) {
  const router = useRouter();
  const [dates, setDates] = useState(initialDates);
  const [recovery, setRecovery] = useState<Attempt | undefined>(() => readAttempt(storageKey, hotelId));
  const [lookup, setLookup] = useState<Lookup | null>(() => recovery || validateStayDates(initialDates) ? null : { dates: initialDates, preferredRoom });
  const [stay, setStay] = useState<DatedStayRooms>();
  const [assignments, setAssignments] = useState<Record<string, GuestsDraft>>({});
  const [review, setReview] = useState<ReviewedStay>();
  const [failure, setFailure] = useState("");
  const [dateErrors, setDateErrors] = useState<Record<string, string>>({});
  const [assignmentErrors, setAssignmentErrors] = useState<Record<string, Record<string, string>>>({});
  const [holding, setHolding] = useState(false);
  const lock = useRef(false);
  const reviewHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!lookup) return;
    const controller = new AbortController();
    void getAvailableRooms(hotelId, lookup.dates, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        setStay(result);
        if (lookup.preferredRoom) {
          if (result.rooms.some((room) => room.id === lookup.preferredRoom)) {
            setAssignments({ [lookup.preferredRoom]: { adults: "1", ages: [] } });
          } else {
            setFailure("The room you selected is no longer available. Choose another room or change your dates.");
          }
        }
      },
      (error) => {
        if (!controller.signal.aborted) {
          setFailure(reservationError(error, "We couldn’t check availability. Try again."));
          setLookup(null);
        }
      },
    );
    return () => controller.abort();
  }, [hotelId, lookup]);

  useEffect(() => { if (review) reviewHeading.current?.focus(); }, [review]);

  function changeDates(next: StayDates) {
    setDates(next);
    setLookup(null);
    setStay(undefined);
    setAssignments({});
    setFailure("");
    setDateErrors({});
  }

  function findRooms(event: FormEvent) {
    event.preventDefault();
    const error = validateStayDates(dates);
    if (error) {
      const dateFields: Record<string, string> = !/^\d{4}-\d{2}-\d{2}$/.test(dates.checkIn) ? { checkIn: 'Enter a valid check-in date.' }
        : dates.checkIn < utcToday() ? { checkIn: 'Check-in cannot be before today.' }
          : !/^\d{4}-\d{2}-\d{2}$/.test(dates.checkOut) ? { checkOut: 'Enter a valid check-out date.' }
            : { checkOut: 'Check-out must be after check-in.' };
      setDateErrors(dateFields);
      setFailure("");
      return;
    }
    setDateErrors({});
    setFailure("");
    setStay(undefined);
    setAssignments({});
    setLookup({ dates });
  }

  function reviewStay(event: FormEvent) {
    event.preventDefault();
    if (!stay) return;
    const error = validateStayDates(stay);
    if (error) {
      setFailure(error);
      return;
    }
    const rooms: ReviewedStay["rooms"] = [];
    for (const room of stay.rooms) {
      const draft = assignments[room.id];
      if (!draft) continue;
      const adults = draft.adults === "" ? NaN : Number(draft.adults);
      const children = draft.ages.map((age) => age === "" ? NaN : Number(age));
      if (!Number.isInteger(adults) || adults < 0 || adults + children.length < 1 || adults + children.length > room.maxOccupancy) {
        setFailure(`Assign at least one guest and no more than ${room.maxOccupancy} guests to ${room.name}.`);
        return;
      }
      if (children.some((age) => !Number.isInteger(age) || age < 0 || age > 17)) {
        setFailure(`Enter an age from 0 to 17 for each child in ${room.name}.`);
        return;
      }
      rooms.push({ ...room, roomId: room.id, adults, children });
    }
    if (!rooms.length) {
      setFailure("Select at least one room.");
      return;
    }
    if (rooms.every((room) => room.adults === 0)) {
      setFailure("Assign at least one adult to this reservation.");
      return;
    }
    setFailure("");
    setReview({ stay, rooms });
  }

  async function holdRooms() {
    if (lock.current || (!review && !recovery)) return;
    lock.current = true;
    setFailure("");
    setHolding(true);
    let attempt = recovery;
    try {
      if (!attempt && review) {
        attempt = {
          key: crypto.randomUUID(),
          request: {
            hotelId,
            checkIn: review.stay.checkIn,
            checkOut: review.stay.checkOut,
            rooms: review.rooms.map(({ roomId, adults, children }) => ({ roomId, adults, children })),
          },
        };
        saveAttempt(storageKey, attempt);
        setRecovery(attempt);
      }
      if (!attempt) return;
      const reservation = await createHotelReservation(attempt.request, attempt.key);
      saveAttempt(storageKey);
      router.replace(reservationPath(reservation.id));
      return;
    } catch (error) {
      const status = (error as Partial<ApiError>).statusCode;
      const fields = apiFieldErrors(error);
      const nextDateErrors = Object.fromEntries(Object.entries(fields).filter(([field]) => field === 'checkIn' || field === 'checkOut'));
      const nextAssignmentErrors: Record<string, Record<string, string>> = {};
      for (const [field, message] of Object.entries(fields)) {
        const match = /^rooms\.(\d+)\.(roomId|adults|children(?:\.\d+)?)$/.exec(field);
        if (!match) continue;
        const roomId = attempt?.request.rooms[Number(match[1])]?.roomId;
        if (!roomId) continue;
        const assignmentField = match[2].startsWith('children.') ? match[2] : match[2];
        nextAssignmentErrors[roomId] = { ...nextAssignmentErrors[roomId], [assignmentField]: message };
      }
      setDateErrors(nextDateErrors);
      setAssignmentErrors(nextAssignmentErrors);
      if (status === 400 || status === 404 || status === 409) {
        saveAttempt(storageKey);
        setRecovery(undefined);
        setReview(undefined);
        if (status !== 400) {
          setLookup(null);
          setStay(undefined);
          setAssignments({});
        }
      }
      setFailure(Object.keys(nextDateErrors).length || Object.keys(nextAssignmentErrors).length ? '' : reservationError(error, attempt
        ? "We couldn’t check the result of your hold request. Retry the same request to recover it."
        : "We couldn’t start your hold request. Try again."));
      setHolding(false);
      lock.current = false;
    }
  }

  function updateGuests(roomId: string, guests: GuestsDraft | undefined) {
    setAssignments((current) => {
      const next = { ...current };
      if (guests) next[roomId] = guests;
      else delete next[roomId];
      return next;
    });
  }

  const selected = review?.rooms;
  const currency = selected?.[0]?.currency;
  const total = currency && selected?.every((room) => room.currency === currency)
    ? { currency, value: selected.reduce((sum, room) => sum + room.totalStayPrice, 0) } : undefined;

  return (
    <ReservationPage title={`Reserve your stay at ${hotelName}`}>
      <Link className={textLink} href={hotelDetailsPath(hotelId, dates)}>Hotel details</Link>
      {failure && <ReservationAlert>{failure}</ReservationAlert>}
      {review && selected && (
        <>
          <h2 className="sr-only" ref={reviewHeading} tabIndex={-1}>Review your room selection</h2>
          <StaySummary stay={review.stay} rooms={selected} total={total} estimate />
        </>
      )}
      {(review || recovery) ? (
        <div className="space-y-3">
          {recovery && !review && (
            <p>Resume your room hold request for {recovery.request.checkIn} to {recovery.request.checkOut}.</p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button onClick={holdRooms} isLoading={holding}>{recovery ? "Recover room hold" : "Hold selected rooms"}</Button>
            {!recovery && <Button variant="outline" onClick={() => setReview(undefined)}>Edit rooms and guests</Button>}
          </div>
        </div>
      ) : (
        <>
          <Card title="Stay dates">
            <form noValidate onSubmit={findRooms} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <div className="grid gap-1"><label htmlFor="stay-check-in">Check-in date</label>
                <input id="stay-check-in" type="date" className={fieldStyle} aria-invalid={dateErrors.checkIn ? true : undefined} aria-describedby={dateErrors.checkIn ? 'stay-check-in-error' : undefined} required min={utcToday()} value={dates.checkIn}
                  onChange={(event) => changeDates({ ...dates, checkIn: event.target.value })} />
                {dateErrors.checkIn && <span id="stay-check-in-error" role="alert" className="text-sm text-danger">{dateErrors.checkIn}</span>}
              </div>
              <div className="grid gap-1"><label htmlFor="stay-check-out">Check-out date</label>
                <input id="stay-check-out" type="date" className={fieldStyle} aria-invalid={dateErrors.checkOut ? true : undefined} aria-describedby={dateErrors.checkOut ? 'stay-check-out-error' : undefined} required value={dates.checkOut}
                  onChange={(event) => changeDates({ ...dates, checkOut: event.target.value })} />
                {dateErrors.checkOut && <span id="stay-check-out-error" role="alert" className="text-sm text-danger">{dateErrors.checkOut}</span>}
              </div>
              <Button type="submit" isLoading={!!lookup && !stay}>Check availability</Button>
            </form>
          </Card>
          {lookup && !stay && <Spinner label="Checking room availability…" />}
          {stay && stay.rooms.length === 0 && (
            <EmptyState title="No rooms available" description="Try different dates to find rooms available for the full stay." />
          )}
          {stay && stay.rooms.length > 0 && (
            <form noValidate onSubmit={reviewStay} className="space-y-4">
              <h2 className="text-xl font-semibold">Choose rooms and assign guests</h2>
              <p className="text-sm text-muted">Each room has its own guest limit. The reservation can include the combined capacity of your selected rooms, and must include at least one adult.</p>
              {(requestedGuests || requestedRooms) && (
                <p>Your search included {[requestedGuests && `${requestedGuests} guests`, requestedRooms && `${requestedRooms} rooms`].filter(Boolean).join(" and ")}.</p>
              )}
              {stay.rooms.map((room) => (
                <RoomFields key={room.id} room={room} guests={assignments[room.id]} errors={assignmentErrors[room.id]} onChange={(guests) => { updateGuests(room.id, guests); setAssignmentErrors((current) => ({ ...current, [room.id]: {} })); }} />
              ))}
              <Button type="submit">Review stay</Button>
            </form>
          )}
        </>
      )}
    </ReservationPage>
  );
}

function RoomFields({ room, guests, errors = {}, onChange }: {
  room: StayRoomOffer;
  guests?: GuestsDraft;
  errors?: Record<string, string>;
  onChange: (guests?: GuestsDraft) => void;
}) {
  const adults = Number(guests?.adults ?? 0);
  const maxChildren = Math.max(0, room.maxOccupancy - adults);
  return (
    <Card>
      <fieldset className="space-y-3">
        <legend className="font-semibold">{room.name} · {room.type}</legend>
        <p>{room.beds} {room.beds === 1 ? "bed" : "beds"} · Up to {room.maxOccupancy} guests · {formatMinorUnits(room.pricePerNight, room.currency)} per night</p>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={!!guests}
            onChange={(event) => onChange(event.target.checked ? { adults: "1", ages: [] } : undefined)} />
          Select {room.name}
        </label>
        {errors.roomId && <p role="alert" className="text-sm text-danger">{errors.roomId}</p>}
        {guests && <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Combobox id={`adults-count-${room.id}`} label={`Adults in ${room.name}`} value={guests.adults} onChange={(value) => {
              const nextAdults = Number(value);
              onChange({ ...guests, adults: value, ages: guests.ages.slice(0, Math.max(0, room.maxOccupancy - nextAdults)) });
            }} options={Array.from({ length: room.maxOccupancy + 1 }, (_, count) => ({
              value: String(count), label: `${count} ${count === 1 ? "adult" : "adults"}`,
            }))} clearable={false} error={errors.adults} />
            <Combobox id={`children-count-${room.id}`} label={`Children in ${room.name}`} value={String(guests.ages.length)} onChange={(value) => {
              const count = Number(value);
              onChange({ ...guests, ages: Array.from({ length: count }, (_, index) => guests.ages[index] ?? "") });
            }} options={Array.from({ length: maxChildren + 1 }, (_, count) => ({
              value: String(count), label: `${count} ${count === 1 ? "child" : "children"}`,
            }))} clearable={false} error={errors.children} />
          </div>
          {guests.ages.length > 0 && <p className="text-sm text-muted">Choose each child’s age at check-in (0–17 years).</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {guests.ages.map((age, index) => (
              <Combobox key={index} id={`child-${index + 1}-age-${room.id}`} label={`Child ${index + 1} age in ${room.name}`} value={age}
                onChange={(value) => onChange({ ...guests, ages: guests.ages.map((current, i) => i === index ? value : current) })}
                options={Array.from({ length: 18 }, (_, years) => ({ value: String(years), label: `${years} ${years === 1 ? "year" : "years"} old` }))}
                placeholder="Select age" searchPlaceholder="Search ages" clearable={false} required error={errors[`children.${index}`]} />
            ))}
          </div>
        </>}
      </fieldset>
    </Card>
  );
}

function readAttempt(key: string, hotelId: string): Attempt | undefined {
  try {
    const stored = JSON.parse(sessionStorage.getItem(key) ?? "null") as Attempt | null;
    if (stored?.request?.hotelId === hotelId && typeof stored.key === "string" && Array.isArray(stored.request.rooms)) return stored;
  } catch {
    // The traveler can still recover existing holds from My reservations.
  }
}

function saveAttempt(key: string, attempt?: Attempt) {
  try {
    if (attempt) sessionStorage.setItem(key, JSON.stringify(attempt));
    else sessionStorage.removeItem(key);
  } catch {
    // In-memory retries still use the same key when storage is unavailable.
  }
}
