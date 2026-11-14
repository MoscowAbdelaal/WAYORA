"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "../../../components/ui/button";
import { Spinner } from "../../../components/ui/spinner";
import { BookingSummaryView } from "../../../features/bookings/booking-summary-view";
import { getFlightBookingSummary } from "../../../lib/api/bookings";
import {
  loadFlightBookingDraft,
  savePaymentHandoff,
  FLIGHT_PAYMENT_HANDOFF_EVENT,
} from "../../../lib/booking-draft";
import type {
  FlightBookingDraft,
  FlightBookingSummary,
} from "../../../types/booking-summary";

type SummaryState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      draft: FlightBookingDraft;
      summary: FlightBookingSummary;
    }
  | { status: "handed-off" };

export default function FlightBookingSummaryPage() {
  const router = useRouter();
  const [state, setState] = useState<SummaryState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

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
        const summary = await getFlightBookingSummary(draft);
        if (active) setState({ status: "ready", draft, summary });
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

  const proceedToPayment = () => {
    if (state.status !== "ready") return;
    const handoff = { draft: state.draft, summary: state.summary };
    savePaymentHandoff(handoff);
    window.dispatchEvent(
      new CustomEvent(FLIGHT_PAYMENT_HANDOFF_EVENT, { detail: handoff }),
    );
    setState({ status: "handed-off" });
  };

  if (state.status === "ready") {
    return (
      <BookingSummaryView
        summary={state.summary}
        onBack={goBack}
        onProceedToPayment={proceedToPayment}
      />
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl space-y-5 px-4 py-10 sm:px-6">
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
          className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
        >
          <p>Your reviewed booking is ready for the payment step.</p>
          <p className="text-sm">
            The payment integration receives this summary through the
            flight-payment handoff event.
          </p>
          <Button type="button" variant="outline" onClick={goBack}>
            Back to passenger details
          </Button>
        </div>
      )}
    </main>
  );
}
