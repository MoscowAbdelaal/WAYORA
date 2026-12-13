"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "../../../components/ui/button";
import { Spinner } from "../../../components/ui/spinner";
import { BookingSummaryView } from "../../../features/bookings/booking-summary-view";
import { listAirports } from "../../../lib/api/flights";
import { airportTimeZoneMap } from "../../../lib/utils/flight-format";
import { ProviderPolicyReview } from "../../../features/bookings/provider-policy-review";
import { PrepaymentSeatSelectionDialog, isSeatSelectionComplete, requiredSeatPassengerIndexes } from "../../../features/bookings/prepayment-seat-selection-dialog";
import {
  getFlightBookingSummary,
  holdFlightBooking,
} from "../../../lib/api/bookings";
import type { FlightBookingHold } from "../../../lib/api/bookings";
import { getFlightBooking, type FlightBookingRecord } from "../../../lib/api/flight-bookings";
import {
  loadFlightBookingDraft,
  savePaymentHandoff,
  FLIGHT_PAYMENT_HANDOFF_EVENT,
} from "../../../lib/booking-draft";
import type {
  FlightBookingDraft,
  FlightBookingSummary,
} from "../../../types/booking-summary";
import type { ApiError } from "../../../types/api";
import type { PolicyAcceptanceReceipt } from "../../../types/booking-policies";

type SummaryState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      draft: FlightBookingDraft;
      summary: FlightBookingSummary;
      airportTimeZones: Record<string, string>;
    }
  | { status: "handed-off" };

export default function FlightBookingSummaryPage() {
  const router = useRouter();
  const [state, setState] = useState<SummaryState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [hold, setHold] = useState<FlightBookingHold>();
  const [seatBooking, setSeatBooking] = useState<FlightBookingRecord>();
  const [showSeatSelection, setShowSeatSelection] = useState(false);
  const [showPolicies, setShowPolicies] = useState(false);
  const [creatingHold, setCreatingHold] = useState(false);
  const [holdError, setHoldError] = useState("");
  const holdKey = useRef<string>(null);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(async () => {
      const draft = loadFlightBookingDraft();
      if (!draft) {
        if (active)
          setState({
            status: "error",
            message:
              "Your booking details are missing or incomplete. Return to passenger details and try again.",
          });
        return;
      }
      try {
        const [summary, airports] = await Promise.all([
          getFlightBookingSummary(draft),
          listAirports().catch(() => []),
        ]);
        if (active) setState({ status: "ready", draft, summary, airportTimeZones: airportTimeZoneMap(airports) });
      } catch (error) {
        const message =
          (error as { message?: string }).message ??
          "We could not load your booking summary. Please try again.";
        if (active) setState({ status: "error", message });
      }
    });
    return () => {
      active = false;
    };
  }, [attempt]);

  const goBack = () => {
    // The draft is intentionally retained in sessionStorage so passenger and baggage data survive review.
    if (window.history.length > 1) router.back();
    else router.push("/");
  };

  const continueFromSummary = async () => {
    if (state.status !== "ready" || creatingHold) return;
    if (hold?.holdExpiresAt && Date.parse(hold.holdExpiresAt) > Date.now()) {
      if (!seatBooking) {
        try {
          setCreatingHold(true);
          setHoldError("");
          const existingBooking = await getFlightBooking(hold.id);
          setSeatBooking(existingBooking);
          if (isSeatSelectionComplete(state.draft, existingBooking, state.airportTimeZones)) setShowPolicies(true);
          else setShowSeatSelection(true);
        } catch (error) {
          const { message } = error as Partial<ApiError>;
          setHoldError((Array.isArray(message) ? message.join(" ") : message) || "We could not load your held seats. Try again.");
        } finally {
          setCreatingHold(false);
        }
        return;
      }
      if (isSeatSelectionComplete(state.draft, seatBooking, state.airportTimeZones)) setShowPolicies(true);
      else setShowSeatSelection(true);
      return;
    }
    if (hold) {
      holdKey.current = null;
      setHold(undefined);
      setSeatBooking(undefined);
    }
    setCreatingHold(true);
    setHoldError("");
    try {
      holdKey.current ??= window.crypto.randomUUID();
      const createdHold = await holdFlightBooking(state.draft, holdKey.current);
      setHold(createdHold);
      const booking = await getFlightBooking(createdHold.id);
      setSeatBooking(booking);
      if (requiredSeatPassengerIndexes(state.draft, booking, state.airportTimeZones).length === 0) setShowPolicies(true);
      else setShowSeatSelection(true);
    } catch (error) {
      const { message } = error as Partial<ApiError>;
      setHoldError(
        (Array.isArray(message) ? message.join(" ") : message) ||
          "We could not prepare your flight hold and seats. Please try again.",
      );
    } finally {
      setCreatingHold(false);
    }
  };

  const proceedToPayment = (receipt: PolicyAcceptanceReceipt) => {
    if (state.status !== "ready" || !hold) return;
    const handoff = {
      bookingId: receipt.bookingId,
      draft: state.draft,
      summary: state.summary,
    };
    savePaymentHandoff(handoff);
    window.dispatchEvent(
      new CustomEvent(FLIGHT_PAYMENT_HANDOFF_EVENT, { detail: handoff }),
    );
    setState({ status: "handed-off" });
    router.push(`/bookings/flight/${receipt.bookingId}/payment`);
  };

  if (state.status === "ready") {
    if (showSeatSelection && seatBooking) {
      return <PrepaymentSeatSelectionDialog
        booking={seatBooking}
        draft={state.draft}
        airportTimeZones={state.airportTimeZones}
        onBack={() => setShowSeatSelection(false)}
        onComplete={(updatedBooking) => { setSeatBooking(updatedBooking); setShowSeatSelection(false); setShowPolicies(true); }}
        onSeatAssigned={(passengerId, direction, seatId) => setSeatBooking((current) => current ? ({
          ...current,
          passengers: current.passengers.map((passenger) => passenger.id !== passengerId ? passenger : ({
            ...passenger,
            seats: [...(passenger.seats ?? []).filter((seat) => seat.direction !== direction), { direction, seatId }],
          })),
        }) : current)}
      />;
    }
    if (hold && showPolicies) {
      return (
        <ProviderPolicyReview
          bookingType="flight"
          bookingId={hold.id}
          total={hold.totalAmount}
          onBack={() => setShowPolicies(false)}
          onAccepted={proceedToPayment}
        />
      );
    }
    return (
      <BookingSummaryView
        summary={state.summary}
        airportTimeZones={state.airportTimeZones}
        onBack={goBack}
        onReviewPolicies={() => void continueFromSummary()}
        seatSelectionComplete={Boolean(seatBooking && isSeatSelectionComplete(state.draft, seatBooking, state.airportTimeZones))}
        creatingHold={creatingHold}
        holdError={holdError}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-50">
        Booking summary
      </h1>
      {state.status === "loading" && (
        <div
          aria-live="polite"
          className="flex items-center gap-3 text-zinc-600 dark:text-zinc-300"
        >
          <Spinner label="Loading your server-calculated booking summary…" />
        </div>
      )}
      {state.status === "error" && (
        <div
          role="alert"
          className="space-y-4 rounded-xl border border-red-200 bg-red-50 p-5 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
        >
          <p>{state.message}</p>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              onClick={() => {
                setState({ status: "loading" });
                setAttempt((value) => value + 1);
              }}
            >
              Try again
            </Button>
            <Button type="button" variant="outline" onClick={goBack}>
              Back to passenger details
            </Button>
          </div>
        </div>
      )}
      {state.status === "handed-off" && (
        <div
          role="status"
          className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900 dark:border-line dark:bg-surface-muted dark:text-success"
        >
          <p>Your reviewed booking is ready for the payment step.</p>
          <Button type="button" variant="outline" onClick={goBack}>
            Back to passenger details
          </Button>
        </div>
      )}
    </div>
  );
}
