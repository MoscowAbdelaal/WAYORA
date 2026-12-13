"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { EmptyState } from "../../components/ui/empty-state";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { Spinner } from "../../components/ui/spinner";
import { StatusBadge } from "../../components/ui/status-badge";
import { cancelFlightBooking, downloadFlightETicket, getFlightBooking, listFlightBookings, quoteFlightCancellation, verifyFlightBookingChange, type CancellationQuote, type FlightBookingRecord, type FlightBookingGroups } from "../../lib/api/flight-bookings";
import { airportTimeZoneMap, formatAirportLocalTime, formatMinorUnits } from "../../lib/utils/flight-format";
import { listAirports } from "../../lib/api/flights";
import { paymentActionMessage, refundStatusMessage } from "../../lib/payments/payment-messages";
import type { ApiError } from "../../types/api";
import { ProtectedRoute } from "../../components/auth/protected-route";
import { HoldCountdown, useHoldSeconds } from "../hotels/reservation-ui";
import { PaginationControls } from "../blog/pagination-controls";
import { FlightBookingChange } from './flight-booking-change';
import { FlightSeatSelection } from './flight-seat-selection';

const labels = { upcoming: "Upcoming", past: "Past", cancelled: "Cancelled" } as const;
const BOOKINGS_PER_PAGE = 10;
const explain = (error: unknown) => { const message = (error as Partial<ApiError>)?.message; return Array.isArray(message) ? message.join(" ") : message || "We couldn’t load your flight booking. Try again."; };

export function MyFlightBookings() {
  return <ProtectedRoute><FlightBookingList /></ProtectedRoute>;
}
function FlightBookingList() {
  const [groups, setGroups] = useState<FlightBookingGroups>(); const [failure, setFailure] = useState(""); const [attempt, setAttempt] = useState(0); const [page, setPage] = useState(1);
  const [timeZones, setTimeZones] = useState<Record<string, string>>({});
  useEffect(() => { const controller = new AbortController(); void Promise.all([listFlightBookings(controller.signal), listAirports().catch(() => [])]).then(([data, airports]) => { if (!controller.signal.aborted) { setGroups(data); setTimeZones(airportTimeZoneMap(airports)); } }, (error) => { if (!controller.signal.aborted) setFailure(explain(error)); }); return () => controller.abort(); }, [attempt]);
  const allBookings = groups ? (Object.keys(labels) as Array<keyof FlightBookingGroups>).flatMap((group) => groups[group].map((booking) => ({ group, booking }))) : [];
  const totalPages = Math.max(1, Math.ceil(allBookings.length / BOOKINGS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const pageBookings = allBookings.slice((currentPage - 1) * BOOKINGS_PER_PAGE, currentPage * BOOKINGS_PER_PAGE);
  const visibleByGroup = Object.fromEntries((Object.keys(labels) as Array<keyof FlightBookingGroups>).map((group) => [group, pageBookings.filter((item) => item.group === group).map((item) => item.booking)])) as FlightBookingGroups;
  return <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-10"><h1 className="text-3xl font-bold">My flight bookings</h1>{!groups && !failure && <Spinner label="Loading flight bookings…" />}{failure && <><FeedbackMessage tone="error" title="Bookings unavailable">{failure}</FeedbackMessage><Button onClick={() => { setFailure(""); setAttempt((n) => n + 1); }}>Try again</Button></>}{groups && (allBookings.length === 0 ? <EmptyState title="No flight bookings yet" description="Your flight reservations will appear here." /> : <>{(Object.keys(labels) as Array<keyof FlightBookingGroups>).map((group) => <section className="space-y-3" key={group}><h2 className="text-xl font-semibold">{labels[group]}</h2>{visibleByGroup[group].length === 0 ? <p>No {labels[group].toLowerCase()} flights on this page.</p> : visibleByGroup[group].map((record) => <BookingCard key={record.id} booking={record} timeZones={timeZones} />)}</section>)}<PaginationControls page={currentPage} totalPages={totalPages} total={allBookings.length} itemLabel="flight bookings" onPageChange={setPage} /></>)}</div>;
}
function BookingCard({ booking, timeZones }: { booking: FlightBookingRecord; timeZones: Readonly<Record<string, string>> }) {
  const route = booking.segments.map((segment) => `${segment.flight.departureAirport} → ${segment.flight.arrivalAirport}`).join(" · ");
  const flights = booking.segments.map((segment) => `${segment.flight.flightNumber} · ${segment.flight.airline.name}`).join(" · ");
  const cabins = [...new Set(booking.segments.map((segment) => segment.cabin.type))].join(" · ");
  const passengers = booking.passengers.map((passenger) => `${passenger.firstName} ${passenger.lastName}`).join(", ");
  return <Card className="flex flex-wrap items-start justify-between gap-4"><div className="space-y-1"><Link className="font-semibold text-brand underline" href={`/flight-bookings/${booking.id}`}>{route} · {booking.bookingReference}</Link><p>{flights}</p><p>{booking.segments.map((s) => formatAirportLocalTime(s.flight.departureTime, s.flight.departureAirport, timeZones)).join(" · ")}</p><p>Passengers: {passengers || booking.passengers.length}</p><p>Cabin: {cabins}</p><p>{formatMinorUnits(booking.totalAmount.value, booking.totalAmount.currency)}</p></div><StatusBadge status={booking.status} /></Card>;
}
export function FlightBookingDetails({ id }: { id: string }) {
  return <ProtectedRoute><BookingDetails key={id} id={id} /></ProtectedRoute>;
}
function BookingDetails({ id }: { id: string }) {
  const [record, setRecord] = useState<FlightBookingRecord>(); const [failure, setFailure] = useState(""); const [attempt, setAttempt] = useState(0);
  const [changeNotice, setChangeNotice] = useState("");
  const [timeZones, setTimeZones] = useState<Record<string, string>>({});
  const [ticketFailure, setTicketFailure] = useState(""); const [downloadingTicket, setDownloadingTicket] = useState(false);
  const hold = useHoldSeconds(record?.status === "Pending Payment" ? record.holdExpiresAt ?? undefined : undefined);
  useEffect(() => { const controller = new AbortController(); void Promise.all([getFlightBooking(id, controller.signal), listAirports().catch(() => [])]).then(([value, airports]) => { if (!controller.signal.aborted) { setRecord(value); setTimeZones(airportTimeZoneMap(airports)); } }, (error) => { if (!controller.signal.aborted) setFailure(explain(error)); }); return () => controller.abort(); }, [id, attempt]);
  useEffect(() => {
    const url = new URL(window.location.href);
    const changeId = url.searchParams.get("flightChange");
    if (!changeId) return;
    let active = true;
    url.searchParams.delete("flightChange");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    if (changeId === "cancelled") { void Promise.resolve().then(() => { if (active) setChangeNotice("Checkout was cancelled. Your existing flight booking is unchanged."); }); return () => { active = false; }; }
    if (!/^[a-f0-9]{24}$/i.test(changeId)) { void Promise.resolve().then(() => { if (active) setChangeNotice("The flight-change payment could not be verified. Refresh the booking status before retrying."); }); return () => { active = false; }; }
    void verifyFlightBookingChange(id, changeId).then((change) => {
      if (!active) return;
      setChangeNotice(change.status === "Applied" ? "Payment confirmed. Your replacement flight is now booked." : change.status === "Cancelled" ? "Checkout did not complete. Your existing flight booking is unchanged." : "Payment is still being verified. Refresh the booking status before retrying.");
      setAttempt((value) => value + 1);
    }).catch(() => {
      if (active) setChangeNotice("We could not verify the flight-change payment yet. Refresh the booking status before retrying.");
    });
    return () => { active = false; };
  }, [id]);
  async function downloadTicket() {
    if (downloadingTicket) return;
    setDownloadingTicket(true);
    setTicketFailure("");
    try {
      const blob = await downloadFlightETicket(id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `wayora-${record!.bookingReference}-e-ticket.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setTicketFailure(explain(error));
    } finally {
      setDownloadingTicket(false);
    }
  }
  if (!record) return <div className="mx-auto max-w-3xl space-y-4 px-4 py-10"><h1 className="text-3xl font-bold">Flight booking</h1>{failure ? <><FeedbackMessage tone="error" title="Booking unavailable">{failure}</FeedbackMessage><Button onClick={() => { setFailure(""); setAttempt((n) => n + 1); }}>Try again</Button></> : <Spinner label="Loading booking details…" />}</div>;
  const canSelectSeat = record.status === 'Confirmed' || (record.status === 'Pending Payment' && hold !== undefined && hold > 0);
  return <div className="mx-auto max-w-3xl space-y-5 px-4 py-10"><Link className="text-blue-700 underline" href="/flight-bookings">← My flight bookings</Link><h1 className="text-3xl font-bold">Flight booking</h1>{changeNotice && <FeedbackMessage tone={changeNotice.startsWith("Payment confirmed") ? "success" : "info"} title="Flight-change payment">{changeNotice}</FeedbackMessage>}<Card className="space-y-4"><dl className="grid gap-3 sm:grid-cols-3"><div><dt>Booking reference</dt><dd className="font-semibold">{record.bookingReference}</dd></div><div><dt>Status</dt><dd><StatusBadge status={record.status} /></dd></div><div><dt>Total</dt><dd>{formatMinorUnits(record.totalAmount.value, record.totalAmount.currency)}</dd></div></dl><HoldCountdown seconds={hold} itemLabel="seat" />{record.status === "Pending Payment" && (hold === 0 ? <FeedbackMessage tone="info" title="Payment hold expired">Your seats are no longer held. Start a new booking to check current availability.</FeedbackMessage> : <Link className="text-blue-700 underline" href={`/bookings/flight/${id}/policies`}>Continue to payment</Link>)}{["Confirmed", "Completed"].includes(record.status) && <div className="space-y-2"><Button variant="outline" onClick={() => void downloadTicket()} isLoading={downloadingTicket}>Download e-ticket (PDF)</Button>{ticketFailure && <FeedbackMessage tone="error" title="Ticket unavailable">{ticketFailure}</FeedbackMessage>}</div>}<h2 className="text-xl font-semibold">Flight segments</h2>{record.segments.map((segment) => <section key={segment.direction} className="rounded-lg border p-3"><h3 className="font-semibold">{segment.direction === "outbound" ? "Outbound" : "Return"} · {segment.flight.flightNumber} · {segment.flight.airline.name}</h3><p>Departure: {formatAirportLocalTime(segment.flight.departureTime, segment.flight.departureAirport, timeZones)}</p><p>Arrival: {formatAirportLocalTime(segment.flight.arrivalTime, segment.flight.arrivalAirport, timeZones)}</p><p>{segment.cabin.type}</p></section>)}<h2 className="text-xl font-semibold">Passengers</h2><ul className="list-disc pl-5">{record.passengers.map((p) => <li key={p.id}>{p.firstName} {p.lastName} · {p.extraBags} extra bags{p.seats?.length ? <ul className="list-inside list-disc pl-4">{p.seats.map((seat) => <li key={seat.direction}>{seat.direction === 'outbound' ? 'Outbound' : 'Return'} seat: {seat.seatId}</li>)}</ul> : null}</li>)}</ul>{record.refund && <FeedbackMessage tone={record.refund.status === "Failed" ? "error" : record.refund.status === "Refunded" ? "success" : "info"} title={record.refund.status === "Failed" ? "Refund needs attention" : record.refund.status === "Refunded" ? "Refund sent" : "Refund processing"}>{refundStatusMessage(record.refund.status, formatMinorUnits(record.refund.amount.value, record.refund.amount.currency))}</FeedbackMessage>}</Card>{canSelectSeat && record.segments.length > 0 && <FlightSeatSelection key={`seats-${record.id}`} booking={record} onChanged={() => setAttempt((n) => n + 1)} />}{record.status === "Confirmed" && <><FlightBookingChange key={`change-${record.id}`} booking={record} timeZones={timeZones} onChanged={() => setAttempt((n) => n + 1)} /><FlightBookingCancellation key={`cancel-${record.id}`} id={id} onCancelled={() => setAttempt((n) => n + 1)} /></>}</div>;
}
export function FlightBookingCancellation({ id, onCancelled }: { id: string; onCancelled: () => void }) {
  const [quote, setQuote] = useState<CancellationQuote>(); const [failure, setFailure] = useState(""); const [busy, setBusy] = useState(false); const lock = useRef(false);
  async function preview() { if (lock.current) return; lock.current = true; setBusy(true); setFailure(""); try { setQuote(await quoteFlightCancellation(id)); } catch (e) { setFailure(paymentActionMessage(e, "quote")); } finally { setBusy(false); lock.current = false; } }
  async function cancel() { if (!quote || lock.current) return; lock.current = true; setBusy(true); setFailure(""); try { await cancelFlightBooking(id); onCancelled(); } catch (e) { setFailure(paymentActionMessage(e, "cancel")); } finally { setBusy(false); lock.current = false; } }
  return <Card title="Cancel this booking" className="space-y-3">{failure && <FeedbackMessage tone="error" title="Cancellation needs attention">{failure}</FeedbackMessage>}{!quote ? <Button variant="outline" onClick={preview} isLoading={busy}>Check cancellation refund</Button> : <><p>Cancel the whole booking, including both round-trip segments? Estimated refund: {formatMinorUnits(quote.refundAmount.value, quote.refundAmount.currency)} ({quote.refundPercentage}%). The backend recalculates the amount when you confirm.</p><div className="flex gap-3"><Button variant="outline" disabled={busy} onClick={() => setQuote(undefined)}>Keep booking</Button><Button variant="danger" isLoading={busy} onClick={cancel}>Confirm cancellation</Button></div></>}</Card>;
}
