"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { EmptyState } from "../../components/ui/empty-state";
import { Spinner } from "../../components/ui/spinner";
import { StatusBadge } from "../../components/ui/status-badge";
import { Combobox } from "../../components/ui/combobox";
import {
  cancelHotelReservation, deleteHotelReview, getHotelReservation, listHotelReservations, quoteHotelCancellation, submitHotelReview, updateHotelReview,
  type CancellationQuote, type HotelReservation, type ReservationGroups,
} from "../../lib/api/hotel-reservations";
import type { HotelReview } from "../../types/hotels";
import { formatMinorUnits } from "../../lib/utils/flight-format";
import { describeCancellationTiers, formatStayDate } from "../../lib/utils/hotel-format";
import { hotelReservationHref } from "../../lib/hotels/search-query";
import { paymentActionMessage, paymentStatusLabel, refundStatusLabel, refundStatusMessage } from "../../lib/payments/payment-messages";
import { reservationError, reservationPath, utcToday } from "../../lib/utils/hotel-reservation";
import type { ApiError } from "../../types/api";
import { actionLink, fieldStyle, HoldCountdown, ReservationAlert, ReservationPage, StaySummary, textLink, useHoldSeconds } from "./reservation-ui";
import { TravelerAccess } from "./traveler-access";
import { PaginationControls } from "../blog/pagination-controls";
import { apiFieldErrors } from "../../lib/api/field-errors";

const groups = { upcoming: "Upcoming", past: "Past", cancelled: "Cancelled" } as const;
const RESERVATIONS_PER_PAGE = 10;

export function MyHotelReservations() {
  return <TravelerAccess><ReservationList /></TravelerAccess>;
}

function ReservationList() {
  const [records, setRecords] = useState<ReservationGroups>();
  const [failure, setFailure] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    void listHotelReservations(controller.signal).then(
      (data) => { if (!controller.signal.aborted) setRecords(data); },
      (error) => { if (!controller.signal.aborted) setFailure(reservationError(error, "We couldn’t load your reservations.")); },
    );
    return () => controller.abort();
  }, [attempt]);

  const allReservations = records
    ? (Object.keys(groups) as Array<keyof ReservationGroups>).flatMap((group) =>
      records[group].map((reservation) => ({ group, reservation })),
    )
    : [];
  const totalPages = Math.max(1, Math.ceil(allReservations.length / RESERVATIONS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const visibleReservations = allReservations.slice(
    (currentPage - 1) * RESERVATIONS_PER_PAGE,
    currentPage * RESERVATIONS_PER_PAGE,
  );
  const visibleByGroup = Object.fromEntries(
    (Object.keys(groups) as Array<keyof ReservationGroups>).map((group) => [
      group,
      visibleReservations.filter((item) => item.group === group).map((item) => item.reservation),
    ]),
  ) as ReservationGroups;

  return (
    <ReservationPage title="My hotel reservations">
      {!records && !failure && <Spinner label="Loading reservations…" />}
      {failure && <>
        <ReservationAlert>{failure}</ReservationAlert>
        <Button onClick={() => { setFailure(""); setAttempt((value) => value + 1); }}>Try again</Button>
      </>}
      {records && (allReservations.length === 0
        ? <EmptyState title="No hotel reservations yet" description="Your room holds and booked stays will appear here." />
        : <>
          {(Object.keys(groups) as Array<keyof ReservationGroups>).map((group) => (
          records[group].length > 0 && visibleByGroup[group].length === 0 ? null : <section className="space-y-3" key={group} aria-labelledby={`stays-${group}`}>
            <h2 className="text-xl font-semibold" id={`stays-${group}`}>{groups[group]}</h2>
            {visibleByGroup[group].length === 0 ? <p>No {groups[group].toLowerCase()} reservations.</p> : (
              <ul className="space-y-3">
                {visibleByGroup[group].map((reservation) => (
                  <li key={reservation.id}>
                    <Card className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1">
                        <Link href={reservationPath(reservation.id)} className={textLink}>
                          {reservation.hotelName ?? "Hotel reservation"} · {reservation.bookingReference}
                        </Link>
                        <p>{formatStayDate(reservation.checkIn)} to {formatStayDate(reservation.checkOut)}</p>
                        <p>Rooms: {reservation.rooms.map((room) => room.name).join(", ")}</p>
                        <p>Guests: {guestSummary(reservation.rooms)}</p>
                        <p>Total: {formatMinorUnits(reservation.totalAmount.value, reservation.totalAmount.currency)}</p>
                      </div>
                      <StatusBadge status={reservation.status} />
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </section>
          ))}
          <PaginationControls
            page={currentPage}
            totalPages={totalPages}
            total={allReservations.length}
            itemLabel="hotel reservations"
            onPageChange={setPage}
          />
        </>
      )}
    </ReservationPage>
  );
}

function guestSummary(rooms: HotelReservation["rooms"]): string {
  const adults = rooms.reduce((total, room) => total + room.adults, 0);
  const children = rooms.reduce((total, room) => total + room.children.length, 0);
  const parts = [`${adults} ${adults === 1 ? "adult" : "adults"}`];
  if (children > 0) parts.push(`${children} ${children === 1 ? "child" : "children"}`);
  return parts.join(", ");
}

export function HotelReservationDetails({ id }: { id: string }) {
  return <TravelerAccess><ReservationDetails key={id} id={id} /></TravelerAccess>;
}

function ReservationDetails({ id }: { id: string }) {
  const [record, setRecord] = useState<HotelReservation>();
  const [failure, setFailure] = useState<{ message: string; status?: number }>();
  const [attempt, setAttempt] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [reviewNotice, setReviewNotice] = useState("");
  const hold = useHoldSeconds(record?.status === "Pending Payment" ? record.holdExpiresAt : undefined);

  useEffect(() => {
    const controller = new AbortController();
    void getHotelReservation(id, controller.signal).then(
      (data) => { if (!controller.signal.aborted) setRecord(data); },
      (error: Partial<ApiError>) => {
        if (controller.signal.aborted) return;
        if (error.statusCode === 401 || error.statusCode === 403 || error.statusCode === 404) setRecord(undefined);
        setFailure({
          status: error.statusCode,
          message: error.statusCode === 404 ? "Reservation not found." : reservationError(error, "We couldn’t load this reservation."),
        });
      },
    ).finally(() => { if (!controller.signal.aborted) setRefreshing(false); });
    return () => controller.abort();
  }, [id, attempt]);

  function refresh() {
    setFailure(undefined);
    setRefreshing(true);
    setAttempt((value) => value + 1);
  }

  if (!record) return (
    <ReservationPage title="Hotel reservation">
      {failure ? (
        <>
          <ReservationAlert>{failure.message}</ReservationAlert>
          {failure.status !== 404 && <Button onClick={refresh}>Try again</Button>}
        </>
      ) : <Spinner label="Loading your reservation…" />}
    </ReservationPage>
  );

  const cancelled = record.status === "Cancelled";
  const expired = hold === 0 || record.status === "Expired";
  const payment = record.payment;
  const paymentPage = `/bookings/hotel/${id}/payment`;
  const paymentPath = payment ? `${paymentPage}?payment=${encodeURIComponent(payment.id)}` : paymentPage;
  const canPay = record.status === "Pending Payment" && hold !== undefined && !expired &&
    (!payment || payment.status === "Pending" || payment.status === "Failed");
  const canCancel = record.status === "Confirmed" && record.checkIn > utcToday();
  const policies = record.acceptedPolicies;
  const { hotelId, checkIn, checkOut } = record;

  return (
    <ReservationPage title={record.status === "Confirmed" ? "Reservation confirmed" : "Hotel reservation"}>
      <Card className="space-y-3">
        <h2 className="text-xl font-semibold">{record.hotelName ?? "Hotel reservation"}</h2>
        <p>{record.city.name}, {record.country.name}</p>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div><dt>Reference</dt><dd className="font-semibold">{record.bookingReference}</dd></div>
          <div><dt>Reservation status</dt><dd><StatusBadge status={record.status} /></dd></div>
          {payment && <div><dt>Payment</dt><dd><StatusBadge status={paymentStatusLabel(payment.status)} /></dd></div>}
          {record.refund && <div><dt>Refund</dt><dd><StatusBadge status={refundStatusLabel(record.refund.status)} /></dd></div>}
        </dl>
        {record.refund && <p role="status">{refundStatusMessage(
          record.refund.status,
          formatMinorUnits(record.refund.amount.value, record.refund.amount.currency),
        )}</p>}
        {cancelled && !record.refund && payment?.status === "Succeeded" && <p role="status">No refund was issued for this cancellation.</p>}
        <HoldCountdown seconds={hold} />
        <div className="flex flex-wrap items-center gap-4">
          {canPay && (
            <Link href={payment ? paymentPath : `/bookings/hotel/${id}/policies`} className={actionLink}>
              {payment ? "Resume payment" : "Review policies and pay"}
            </Link>
          )}
          {!canPay && payment && (expired || record.status === "Pending Payment") && (
            <Link href={paymentPath} className={textLink}>Check payment status</Link>
          )}
          {expired && <Link href={hotelReservationHref({ hotelId, checkIn, checkOut })} className={textLink}>Check availability for a new hold</Link>}
          <Button variant="outline" onClick={refresh} isLoading={refreshing}>Refresh status</Button>
        </div>
      </Card>
      {failure && <ReservationAlert>{failure.message}</ReservationAlert>}
      <StaySummary stay={record} rooms={record.rooms} total={record.totalAmount} />
      {policies && (
        <Card title="Accepted hotel policies">
          <p>Check-in time {policies.checkInTime ?? "unavailable"} · Check-out time {policies.checkOutTime ?? "unavailable"}</p>
          <h4 className="mt-3 font-semibold">Cancellation policy</h4>
          {policies.cancellationPolicy.tiers.length > 0 && (
            <ul className="list-disc pl-5">
              {describeCancellationTiers(policies.cancellationPolicy.tiers).map((line) => <li key={line}>{line}</li>)}
            </ul>
          )}
          <p>0% refund when no tier applies.</p>
        </Card>
      )}
      {canCancel && <Cancellation id={id} onCancelled={(refund) => {
        setRecord({ ...record, status: "Cancelled", refund: refund ?? undefined });
        refresh();
      }} />}
      {reviewNotice && <p role="status">{reviewNotice}</p>}
      {record.reviewStatus === "eligible" && <ReviewStay id={id} onReview={(review) => { setRecord({ ...record, reviewStatus: "submitted", review }); setReviewNotice("Your review has been submitted."); }} />}
      {record.reviewStatus === "submitted" && record.review && <ManageReview
        review={record.review}
        onUpdated={(review) => { setRecord({ ...record, review }); setReviewNotice("Your review has been updated."); }}
        onDeleted={() => { setRecord({ ...record, reviewStatus: "eligible", review: undefined }); setReviewNotice("Your review has been deleted."); }}
      />}
      {record.reviewStatus === "submitted" && !record.review && <p role="status">Your review has been submitted.</p>}
    </ReservationPage>
  );
}

function Cancellation({ id, onCancelled }: {
  id: string;
  onCancelled: (refund: HotelReservation["refund"] | null) => void;
}) {
  const [quote, setQuote] = useState<CancellationQuote>();
  const [busy, setBusy] = useState<"quote" | "cancel">();
  const [failure, setFailure] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const locked = useRef(false);
  const confirmation = useRef<HTMLHeadingElement>(null);

  useEffect(() => { if (quote) confirmation.current?.focus(); }, [quote]);

  async function preview() {
    if (locked.current) return;
    locked.current = true;
    setBusy("quote");
    setFailure("");
    try {
      setQuote(await quoteHotelCancellation(id));
    } catch (error) {
      setFailure(paymentActionMessage(error, "quote"));
    } finally {
      setBusy(undefined);
      locked.current = false;
    }
  }

  async function cancel() {
    if (locked.current || !quote) return;
    locked.current = true;
    setBusy("cancel");
    setFailure("");
    try {
      const result = await cancelHotelReservation(id);
      onCancelled(result.refund);
    } catch (error) {
      const status = (error as ApiError).statusCode;
      const unknown = !status || status >= 500;
      setUncertain(unknown);
      if (!unknown) setQuote(undefined);
      setFailure(paymentActionMessage(error, "cancel"));
    } finally {
      setBusy(undefined);
      locked.current = false;
    }
  }

  return (
    <Card title="Cancel reservation" className="space-y-3">
      {failure && <ReservationAlert>{failure}</ReservationAlert>}
      {!quote ? (
        <Button variant="outline" onClick={preview} isLoading={busy === "quote"}>Check cancellation refund</Button>
      ) : (
        <div className="space-y-3">
          <h4 ref={confirmation} tabIndex={-1} className="font-semibold">Cancel all rooms in this reservation?</h4>
          <p>Estimated refund {formatMinorUnits(quote.refundAmount.value, quote.refundAmount.currency)} ({quote.refundPercentage}%). The final amount is calculated when you confirm.</p>
          <div className="flex flex-wrap gap-3">
            {!uncertain && <Button variant="outline" disabled={!!busy} onClick={() => { setQuote(undefined); setFailure(""); }}>Keep reservation</Button>}
            <Button variant="danger" onClick={cancel} isLoading={busy === "cancel"}>{uncertain ? "Retry cancellation" : "Cancel entire reservation"}</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function ReviewStay({ id, onReview }: { id: string; onReview: (review: HotelReview) => void }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [rating, setRating] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const locked = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    const data = new FormData(event.currentTarget);
    const rating = Number(data.get("rating"));
    const text = String(data.get("text") ?? "").trim();
    const localErrors = { ...(!Number.isInteger(rating) || rating < 1 || rating > 5 ? { rating: "Choose a rating from 1 to 5." } : {}), ...(text.length > 1000 ? { text: "Keep your review within 1,000 characters." } : {}) };
    if (Object.keys(localErrors).length) { setFieldErrors(localErrors); setFailure(""); return; }
    locked.current = true;
    setBusy(true);
    setFailure("");
    setFieldErrors({});
    try {
      const review = await submitHotelReview(id, { rating, ...(text && { text }) });
      onReview(review);
    } catch (error) {
      if ((error as ApiError).statusCode === 409) {
        const current = await getHotelReservation(id).catch(() => undefined);
        if (current?.reviewStatus === "submitted" && current.review) {
          onReview(current.review);
          return;
        }
      }
      const fields = apiFieldErrors(error);
      const reviewFields = Object.fromEntries(Object.entries(fields).filter(([field]) => field === "rating" || field === "text"));
      if (Object.keys(reviewFields).length) setFieldErrors(reviewFields);
      else setFailure(reservationError(error, "We couldn’t submit your review. Try again."));
    } finally {
      setBusy(false);
      locked.current = false;
    }
  }

  return (
    <Card title="Review your stay">
      <form className="space-y-3" onSubmit={submit}>
        <Combobox id={`review-rating-${id}`} className="max-w-xs" label="Rating" name="rating" value={rating} onChange={(value) => { setRating(value); setFieldErrors((current) => ({ ...current, rating: "" })); }} required placeholder="Choose a rating" searchPlaceholder="Choose a rating" options={[5, 4, 3, 2, 1].map((value) => ({ value: String(value), label: `${value} out of 5` }))} error={fieldErrors.rating} />
        <label className="grid gap-1">Review (optional)
          <textarea className={fieldStyle} name="text" maxLength={1000} rows={4} aria-invalid={fieldErrors.text ? true : undefined} aria-describedby={fieldErrors.text ? `review-text-error-${id}` : undefined} onChange={() => setFieldErrors((current) => ({ ...current, text: "" }))} />
        </label>
        {fieldErrors.text && <p id={`review-text-error-${id}`} role="alert" className="text-sm text-danger">{fieldErrors.text}</p>}
        {failure && <ReservationAlert>{failure}</ReservationAlert>}
        <Button type="submit" isLoading={busy}>Submit review</Button>
      </form>
    </Card>
  );
}

function ManageReview({ review, onUpdated, onDeleted }: {
  review: HotelReview;
  onUpdated: (review: HotelReview) => void;
  onDeleted: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState<"save" | "delete">();
  const [failure, setFailure] = useState("");
  const [rating, setRating] = useState(String(review.rating));
  const [text, setText] = useState(review.text);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const locked = useRef(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    const value = Number(rating);
    const trimmed = text.trim();
    const localErrors = { ...(!Number.isInteger(value) || value < 1 || value > 5 ? { rating: "Choose a rating from 1 to 5." } : {}), ...(trimmed.length > 1000 ? { text: "Keep your review within 1,000 characters." } : {}) };
    if (Object.keys(localErrors).length) { setFieldErrors(localErrors); setFailure(""); return; }
    locked.current = true;
    setBusy("save");
    setFailure("");
    setFieldErrors({});
    try {
      const updated = await updateHotelReview(review.id, { rating: value, text: trimmed });
      onUpdated(updated);
      setEditing(false);
    } catch (error) {
      const fields = apiFieldErrors(error);
      const reviewFields = Object.fromEntries(Object.entries(fields).filter(([field]) => field === "rating" || field === "text"));
      if (Object.keys(reviewFields).length) setFieldErrors(reviewFields);
      else setFailure(reservationError(error, "We couldn’t update your review. Try again."));
    } finally {
      setBusy(undefined);
      locked.current = false;
    }
  }

  async function remove() {
    if (locked.current) return;
    locked.current = true;
    setBusy("delete");
    setFailure("");
    try {
      await deleteHotelReview(review.id);
      onDeleted();
    } catch (error) {
      setFailure(reservationError(error, "We couldn’t delete your review. Try again."));
    } finally {
      setBusy(undefined);
      locked.current = false;
    }
  }

  return (
    <Card title="Your review">
      {editing ? (
        <form className="space-y-3" onSubmit={save}>
          <Combobox id={`edit-review-rating-${review.id}`} className="max-w-xs" label="Rating" name="rating" value={rating} onChange={(next) => { setRating(next); setFieldErrors((current) => ({ ...current, rating: "" })); }} required placeholder="Choose a rating" searchPlaceholder="Choose a rating" options={[5, 4, 3, 2, 1].map((value) => ({ value: String(value), label: `${value} out of 5` }))} error={fieldErrors.rating} />
          <label className="grid gap-1">Review (optional)
            <textarea className={fieldStyle} value={text} onChange={(event) => { setText(event.target.value); setFieldErrors((current) => ({ ...current, text: "" })); }} maxLength={1000} rows={4} aria-invalid={fieldErrors.text ? true : undefined} aria-describedby={fieldErrors.text ? `edit-review-text-error-${review.id}` : undefined} />
          </label>
          {fieldErrors.text && <p id={`edit-review-text-error-${review.id}`} role="alert" className="text-sm text-danger">{fieldErrors.text}</p>}
          {failure && <ReservationAlert>{failure}</ReservationAlert>}
          <div className="flex flex-wrap gap-3"><Button type="submit" isLoading={busy === "save"}>Save review</Button><Button type="button" variant="outline" onClick={() => { setRating(String(review.rating)); setText(review.text); setEditing(false); setFailure(""); }}>Cancel</Button></div>
        </form>
      ) : (
        <div className="space-y-3">
          <p className="font-medium">{review.rating} out of 5</p>
          <p className="whitespace-pre-wrap">{review.text || "No written comment."}</p>
          {failure && <ReservationAlert>{failure}</ReservationAlert>}
          {confirmingDelete ? (
            <div className="space-y-2" role="group" aria-label="Confirm review deletion">
              <p>Delete your rating and review? This updates the hotel’s average rating.</p>
              <div className="flex flex-wrap gap-3"><Button type="button" variant="danger" isLoading={busy === "delete"} onClick={() => void remove()}>Confirm delete</Button><Button type="button" variant="outline" onClick={() => { setConfirmingDelete(false); setFailure(""); }}>Keep review</Button></div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-3"><Button type="button" variant="outline" onClick={() => setEditing(true)}>Edit review</Button><Button type="button" variant="danger" onClick={() => setConfirmingDelete(true)}>Delete review</Button></div>
          )}
        </div>
      )}
    </Card>
  );
}
