"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { Spinner } from "../../components/ui/spinner";
import { getFlightSeatMap } from "../../lib/api/flights";
import { apiErrorText } from "../../lib/api/errors";
import { selectFlightBookingSeat, type FlightBookingRecord } from "../../lib/api/flight-bookings";
import type { FlightBookingDraft } from "../../types/booking-summary";
import type { CabinType, FlightSeatMap } from "../../types/flights";

type Direction = "outbound" | "return";

interface Props {
  booking: FlightBookingRecord;
  draft: FlightBookingDraft;
  airportTimeZones: Readonly<Record<string, string>>;
  onBack: () => void;
  onComplete: (booking: FlightBookingRecord) => void;
  onSeatAssigned: (passengerId: string, direction: Direction, seatId: string) => void;
}

export function PrepaymentSeatSelectionDialog({ booking, draft, airportTimeZones, onBack, onComplete, onSeatAssigned }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [direction, setDirection] = useState<Direction>("outbound");
  const [passengerIndex, setPassengerIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const [mapAttempt, setMapAttempt] = useState(0);
  const [assignments, setAssignments] = useState<Record<string, string>>(() => Object.fromEntries(
    booking.passengers.flatMap((passenger) => (passenger.seats ?? []).map((seat) => [`${passenger.id}:${seat.direction}`, seat.seatId])),
  ));
  const directions = booking.segments.map((segment) => segment.direction);
  const segment = booking.segments.find((item) => item.direction === direction) ?? booking.segments[0];
  const requiredPassengerIndexes = useMemo(() => requiredSeatPassengerIndexes(draft, booking, airportTimeZones), [draft, booking, airportTimeZones]);
  const requiredKeys = requiredPassengerIndexes.flatMap((index) => directions.map((item) => `${booking.passengers[index]?.id}:${item}`));
  const completeCount = requiredKeys.filter((key) => Boolean(assignments[key])).length;
  const allComplete = completeCount === requiredKeys.length;
  const currentPassenger = booking.passengers[passengerIndex];
  const currentAssignment = currentPassenger ? assignments[`${currentPassenger.id}:${direction}`] : undefined;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);

  async function chooseSeat(seatId: string) {
    if (saving || !currentPassenger) return;
    setSaving(true);
    setFailure("");
    try {
      await selectFlightBookingSeat(booking.id, currentPassenger.id, seatId, direction);
      setAssignments((current) => ({ ...current, [`${currentPassenger.id}:${direction}`]: seatId }));
      onSeatAssigned(currentPassenger.id, direction, seatId);
    } catch (error) {
      setFailure(apiErrorText(error, "That seat is no longer available. Choose another seat."));
      setMapAttempt((attempt) => attempt + 1);
    } finally {
      setSaving(false);
    }
  }

  const closeToSummary = () => {
    if (saving) return;
    dialogRef.current?.close();
    onBack();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="prepayment-seat-title"
      onCancel={(event) => { event.preventDefault(); closeToSummary(); }}
      onClick={(event) => { if (event.target === dialogRef.current) closeToSummary(); }}
      className="fixed inset-0 m-auto max-h-[94dvh] w-[min(96vw,68rem)] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-card border border-line bg-surface p-0 text-foreground shadow-menu backdrop:bg-foreground/50"
    >
      <div className="space-y-5 p-4 sm:p-7">
        <header className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">Before payment</p>
            <h2 id="prepayment-seat-title" className="mt-1 text-2xl font-semibold">Choose your seats</h2>
            <p className="mt-2 max-w-2xl text-sm text-muted">Select one seat for each adult or child on every flight. Infants under 2 do not need a seat. Seats are held while your booking hold is active.</p>
          </div>
          <Button variant="outline" size="sm" onClick={closeToSummary} aria-label="Return to booking summary">Back</Button>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-surface-muted px-4 py-3">
          <p className="text-sm font-medium" aria-live="polite">{completeCount} of {requiredKeys.length} required seats selected</p>
          <div className="flex flex-wrap gap-2">
            {directions.map((item) => (
              <Button key={item} size="sm" variant={direction === item ? "primary" : "outline"} aria-pressed={direction === item} onClick={() => { setDirection(item); setFailure(""); }}>
                {item === "outbound" ? "Outbound" : "Return"}
              </Button>
            ))}
          </div>
        </div>

        {requiredPassengerIndexes.length === 0 ? (
          <FeedbackMessage tone="info" title="No seat selection needed">All passengers on this booking are infants and do not occupy a seat.</FeedbackMessage>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
            <nav aria-label="Passengers" className="grid content-start gap-2 sm:grid-cols-2 lg:grid-cols-1">
              {booking.passengers.map((passenger, index) => {
                const key = `${passenger.id}:${direction}`;
                const seat = assignments[key];
                const required = requiredPassengerIndexes.includes(index);
                return (
                  <button
                    key={passenger.id}
                    type="button"
                    disabled={!required || saving}
                    aria-current={passengerIndex === index ? "step" : undefined}
                    onClick={() => { setPassengerIndex(index); setFailure(""); }}
                    className={`min-h-12 rounded-control border px-4 py-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-default ${passengerIndex === index ? "border-brand bg-brand/10" : "border-line bg-surface hover:bg-surface-muted"}`}
                  >
                    <span className="block font-semibold">{passenger.firstName} {passenger.lastName}</span>
                    <span className="mt-1 block text-xs text-muted">{required ? seat ? `Seat ${seat}` : "Choose a seat" : "Infant · no seat needed"}</span>
                  </button>
                );
              })}
            </nav>

            {segment && currentPassenger && requiredPassengerIndexes.includes(passengerIndex) ? (
              <CabinSeatMap
                key={`${segment.flight.id}:${direction}:${mapAttempt}`}
                flightId={segment.flight.id}
                cabinId={segment.cabin.id}
                direction={direction}
                assignedSeat={currentAssignment}
                saving={saving}
                failure={failure}
                onChoose={chooseSeat}
                onFailureRetry={() => { setFailure(""); setMapAttempt((attempt) => attempt + 1); }}
              />
            ) : (
              <div className="flex min-h-40 items-center justify-center rounded-card border border-dashed border-line p-6 text-center text-sm text-muted">This passenger does not need a seat.</div>
            )}
          </div>
        )}

        <footer className="flex flex-col-reverse justify-between gap-3 border-t border-line pt-4 sm:flex-row sm:items-center">
          <p className="text-xs text-muted">Unavailable seats remain visible on the cabin map and cannot be selected.</p>
          <Button size="lg" disabled={!allComplete || saving} onClick={() => { dialogRef.current?.close(); onComplete(booking); }}>
            Continue to provider policies
          </Button>
        </footer>
      </div>
    </dialog>
  );
}

function CabinSeatMap({ flightId, cabinId, direction, assignedSeat, saving, failure, onChoose, onFailureRetry }: {
  flightId: string;
  cabinId: string;
  direction: Direction;
  assignedSeat?: string;
  saving: boolean;
  failure: string;
  onChoose: (seatId: string) => void;
  onFailureRetry: () => void;
}) {
  const [map, setMap] = useState<FlightSeatMap>();
  const [loadFailure, setLoadFailure] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void getFlightSeatMap(flightId, controller.signal).then(
      (result) => { if (!controller.signal.aborted) setMap(result); },
      (error) => { if (!controller.signal.aborted) setLoadFailure(apiErrorText(error, "Seat availability could not be loaded.")); },
    ).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [flightId, attempt]);

  const cabin = map?.cabins.find((item) => item.cabinId === cabinId);
  if (loading) return <div className="flex min-h-60 items-center justify-center"><Spinner label="Loading the cabin seat map…" /></div>;
  if (loadFailure) return <FeedbackMessage tone="error" title="Seat map unavailable">{loadFailure}<Button size="sm" variant="outline" onClick={() => { setLoading(true); setLoadFailure(""); setAttempt((value) => value + 1); }}>Reload seat map</Button></FeedbackMessage>;
  if (!cabin) return <FeedbackMessage tone="error" title="Seat map unavailable">This cabin’s seat layout could not be found. Go back and restart the booking.</FeedbackMessage>;

  const availableCount = cabin.seats.filter((seat) => seat.available && seat.seatId !== assignedSeat).length;
  const rows = Array.from({ length: cabin.rows }, (_, index) => cabin.seats.filter((seat) => seat.row === index + 1));
  const splitAt = Math.ceil(cabin.seatLetters.length / 2);
  const seatStyle = seatShape(cabin.type);

  return (
    <section aria-label={`${cabin.type} cabin seating`} className="space-y-3 rounded-card border border-line bg-surface-muted/50 p-3 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{cabin.type} cabin · {direction === "outbound" ? "Outbound" : "Return"}</h3>
          <p className="text-sm text-muted">{availableCount} available {availableCount === 1 ? "seat" : "seats"} for {cabin.type}</p>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted" aria-label="Seat legend">
          <span><i className="mr-1 inline-block h-3 w-3 rounded border border-line bg-surface align-middle" />Available</span>
          <span><i className="mr-1 inline-block h-3 w-3 rounded border border-brand bg-brand align-middle" />Selected</span>
          <span><i className="mr-1 inline-block h-3 w-3 rounded border border-line bg-surface-muted align-middle" />Unavailable</span>
        </div>
      </div>
      {failure && <FeedbackMessage tone="error" title="Seat unavailable">{failure} Refresh the map and choose another.</FeedbackMessage>}
      <div className="relative mx-auto max-w-xl rounded-[3rem] border-x-2 border-line bg-surface px-3 pb-5 pt-3 sm:px-6">
        <div className="mb-4 flex items-center justify-center gap-2 border-b border-dashed border-line pb-3 text-xs font-semibold uppercase tracking-widest text-muted">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 3 9.5 11 4 14v2l6-1 1 6h2l1-6 6 1v-2l-5.5-3L12 3Z" /></svg>
          Front of aircraft
        </div>
        <div className="space-y-2" role="group" aria-label={`${cabin.type} seats`}>
          {rows.map((row, index) => {
            const left = row.filter((seat) => cabin.seatLetters.indexOf(seat.letter) < splitAt);
            const right = row.filter((seat) => cabin.seatLetters.indexOf(seat.letter) >= splitAt);
            return (
              <div key={index} className="grid grid-cols-[1.5rem_minmax(0,1fr)_1.5rem_minmax(0,1fr)] items-center gap-1 sm:gap-2">
                <span className="text-center text-[0.65rem] text-muted">{index + 1}</span>
                <div className="flex justify-end gap-1 sm:gap-2">{left.map((seat) => <SeatButton key={seat.seatId} seat={seat} selected={seat.seatId === assignedSeat} disabled={saving} shape={seatStyle} onChoose={onChoose} />)}</div>
                <span aria-hidden="true" className="text-center text-[0.6rem] text-muted">·</span>
                <div className="flex justify-start gap-1 sm:gap-2">{right.map((seat) => <SeatButton key={seat.seatId} seat={seat} selected={seat.seatId === assignedSeat} disabled={saving} shape={seatStyle} onChoose={onChoose} />)}</div>
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex justify-center border-t border-dashed border-line pt-3 text-xs text-muted">Rear of aircraft</div>
      </div>
      <p className="text-center text-xs text-muted">Seat availability is checked again when you select a seat.</p>
      {failure && <Button size="sm" variant="outline" onClick={onFailureRetry}>Refresh seats</Button>}
    </section>
  );
}

function SeatButton({ seat, selected, disabled, shape, onChoose }: {
  seat: { seatId: string; available: boolean };
  selected: boolean;
  disabled: boolean;
  shape: string;
  onChoose: (seatId: string) => void;
}) {
  const unavailable = !seat.available && !selected;
  return (
    <button
      type="button"
      aria-label={`${seat.seatId}, ${selected ? "selected" : unavailable ? "unavailable" : "available"}`}
      aria-pressed={selected}
      disabled={disabled || unavailable}
      onClick={() => onChoose(seat.seatId)}
      className={`min-h-9 min-w-8 flex-1 max-w-12 border px-1 text-[0.65rem] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-55 sm:min-h-10 sm:min-w-10 sm:text-xs ${shape} ${selected ? "border-brand bg-brand text-white dark:text-background" : unavailable ? "border-line bg-surface-muted text-muted" : "border-line bg-surface text-foreground hover:bg-brand/10"}`}
    >{seat.seatId}</button>
  );
}

function seatShape(type: CabinType): string {
  if (type === "First") return "rounded-[45%]";
  if (type === "Business") return "rounded-2xl";
  if (type === "Premium Economy") return "rounded-xl";
  return "rounded-md";
}

export function requiresSeat(dateOfBirth: string, departureTime: string, timeZone: string): boolean {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(departureTime));
  const part = (type: "year" | "month" | "day") => parts.find((entry) => entry.type === type)?.value ?? "";
  const departureDate = `${part("year")}-${part("month")}-${part("day")}`;
  const [birthYear, birthMonth, birthDay] = dateOfBirth.split("-").map(Number);
  const [departureYear, departureMonth, departureDay] = departureDate.split("-").map(Number);
  let age = departureYear - birthYear;
  if (departureMonth < birthMonth || (departureMonth === birthMonth && departureDay < birthDay)) age -= 1;
  return age >= 2;
}

export function requiredSeatPassengerIndexes(draft: FlightBookingDraft, booking: FlightBookingRecord, airportTimeZones: Readonly<Record<string, string>>): number[] {
  const outbound = booking.segments.find((item) => item.direction === "outbound");
  if (!outbound) return [];
  const zone = airportTimeZones[outbound.flight.departureAirport.toUpperCase()] ?? "UTC";
  return draft.passengers.flatMap((passenger, index) => requiresSeat(passenger.dateOfBirth, outbound.flight.departureTime, zone) ? [index] : []);
}

export function isSeatSelectionComplete(draft: FlightBookingDraft, booking: FlightBookingRecord, airportTimeZones: Readonly<Record<string, string>>): boolean {
  return requiredSeatPassengerIndexes(draft, booking, airportTimeZones).every((index) => {
    const passenger = booking.passengers[index];
    return Boolean(passenger) && booking.segments.every((segment) => passenger.seats?.some((seat) => seat.direction === segment.direction && Boolean(seat.seatId)));
  });
}
