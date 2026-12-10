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
  cancelHotelReservation, getHotelReservation, listHotelReservations, quoteHotelCancellation, submitHotelReview,
  type CancellationQuote, type HotelReservation, type ReservationGroups,
} from "../../lib/api/hotel-reservations";
import { formatMinorUnits } from "../../lib/utils/flight-format";
import { describeCancellationTiers, formatStayDate } from "../../lib/utils/hotel-format";
import { hotelReservationHref } from "../../lib/hotels/search-query";
import { reservationError, reservationPath, utcToday } from "../../lib/utils/hotel-reservation";
import type { ApiError } from "../../types/api";
import { actionLink, fieldStyle, HoldCountdown, ReservationAlert, ReservationPage, StaySummary, textLink, useHoldSeconds } from "./reservation-ui";
import { TravelerAccess } from "./traveler-access";
import { PaginationControls } from "../blog/pagination-controls";

const groups = { upcoming: "Upcoming", past: "Past", cancelled: "Cancelled" } as const;
const RESERVATIONS_PER_PAGE = 5;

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
                        <p>{reservation.rooms.length} {reservation.rooms.length === 1 ? "room" : "rooms"} · {formatMinorUnits(reservation.totalAmount.value, reservation.totalAmount.currency)}</p>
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

export function HotelReservationDetails({ id }: { id: string }) {
  return <TravelerAccess><ReservationDetails key={id} id={id} /></TravelerAccess>;
}

function ReservationDetails({ id }: { id: string }) {
  const [record, setRecord] = useState<HotelReservation>();
  const [failure, setFailure] = useState<{ message: string; status?: number }>();
  const [attempt, setAttempt] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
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
          {payment && <div><dt>Payment status</dt><dd><StatusBadge status={payment.status} /></dd></div>}
          {record.refund && <div><dt>Refund status</dt><dd><StatusBadge status={record.refund.status} /></dd></div>}
        </dl>
        {record.refund && <p role="status">
          {record.refund.status === "Pending" && `Refund of ${formatMinorUnits(record.refund.amount.value, record.refund.amount.currency)} is pending.`}
          {record.refund.status === "Refunded" && `Refunded ${formatMinorUnits(record.refund.amount.value, record.refund.amount.currency)}.`}
          {record.refund.status === "Failed" && `Refund of ${formatMinorUnits(record.refund.amount.value, record.refund.amount.currency)} failed.`}
        </p>}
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
      {record.reviewStatus === "eligible" && <ReviewStay id={id} onReview={() => setRecord({ ...record, reviewStatus: "submitted" })} />}
      {record.reviewStatus === "submitted" && <p role="status">Your review has been submitted.</p>}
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
      setFailure(reservationError(error, "We couldn’t load a cancellation quote. Try again."));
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
      setFailure(reservationError(error, "We couldn’t check your cancellation result. Retry to recover it."));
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

function ReviewStay({ id, onReview }: { id: string; onReview: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [rating, setRating] = useState("");
  const locked = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    const data = new FormData(event.currentTarget);
    const rating = Number(data.get("rating"));
    const text = String(data.get("text") ?? "").trim();
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || text.length > 1000) {
      setFailure("Choose a rating from 1 to 5 and keep your review within 1,000 characters.");
      return;
    }
    locked.current = true;
    setBusy(true);
    setFailure("");
    try {
      await submitHotelReview(id, { rating, ...(text && { text }) });
      onReview();
    } catch (error) {
      if ((error as ApiError).statusCode === 409) {
        const current = await getHotelReservation(id).catch(() => undefined);
        if (current?.reviewStatus === "submitted") {
          onReview();
          return;
        }
      }
      setFailure(reservationError(error, "We couldn’t submit your review. Try again."));
    } finally {
      setBusy(false);
      locked.current = false;
    }
  }

  return (
    <Card title="Review your stay">
      <form className="space-y-3" onSubmit={submit}>
        <Combobox id={`review-rating-${id}`} className="max-w-xs" label="Rating" name="rating" value={rating} onChange={setRating} required placeholder="Choose a rating" searchPlaceholder="Choose a rating" options={[5, 4, 3, 2, 1].map((value) => ({ value: String(value), label: `${value} out of 5` }))} />
        <label className="grid gap-1">Review (optional)
          <textarea className={fieldStyle} name="text" maxLength={1000} rows={4} />
        </label>
        {failure && <ReservationAlert>{failure}</ReservationAlert>}
        <Button type="submit" isLoading={busy}>Submit review</Button>
      </form>
    </Card>
  );
}
