"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { Spinner } from "../../components/ui/spinner";
import {
  acceptBookingPolicies,
  getBookingPolicies,
} from "../../lib/api/bookings";
import { formatMinorUnits } from "../../lib/utils/flight-format";
import type { ApiError } from "../../types/api";
import type {
  BookingPolicyReview,
  PolicyAcceptanceReceipt,
  PolicyBookingType,
} from "../../types/booking-policies";
import type { BookingMoney } from "../../types/booking-summary";

type ReviewState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "review"; review: BookingPolicyReview }
  | { status: "accepted" };

export function ProviderPolicyReview({
  bookingType,
  bookingId,
  total,
  onBack,
  onAccepted,
  context,
}: {
  bookingType: PolicyBookingType;
  bookingId: string;
  total?: BookingMoney;
  onBack?: () => void;
  onAccepted?: (receipt: PolicyAcceptanceReceipt) => void;
  context?: ReactNode;
}) {
  const [state, setState] = useState<ReviewState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    void getBookingPolicies(bookingType, bookingId, controller.signal).then(
      (review) => {
        if (!controller.signal.aborted) setState({ status: "review", review });
      },
      (error: Partial<ApiError>) => {
        if (controller.signal.aborted) return;
        setNotice("");
        setState({
          status: "error",
          message: errorMessage(
            error,
            "We could not load the provider policies.",
          ),
        });
      },
    );
    return () => controller.abort();
  }, [attempt, bookingId, bookingType]);

  function reload() {
    setChecked(false);
    setState({ status: "loading" });
    setAttempt((value) => value + 1);
  }

  async function accept() {
    const signal = request.current?.signal;
    if (
      !signal ||
      signal.aborted ||
      state.status !== "review" ||
      !checked ||
      saving
    )
      return;
    setSaving(true);
    setNotice("");
    let receipt: PolicyAcceptanceReceipt;
    try {
      receipt = await acceptBookingPolicies(
        bookingType,
        bookingId,
        state.review.revision,
        signal,
      );
    } catch (error) {
      if (signal.aborted) return;
      const failure = error as Partial<ApiError>;
      setNotice(
        errorMessage(
          failure,
          "We could not save your policy acceptance. Please try again.",
        ),
      );
      if (failure.statusCode === 409) reload();
      return;
    } finally {
      if (!signal.aborted) setSaving(false);
    }
    if (signal.aborted) return;
    setState({ status: "accepted" });
    onAccepted?.(receipt);
  }

  return (
    <main className="mx-auto w-full max-w-3xl space-y-5 px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-bold">Review provider policies</h1>
      {context}
      {state.status === "loading" && (
        <Spinner label="Loading provider policies…" />
      )}
      {state.status === "error" && (
        <FeedbackMessage tone="error" title="Policies could not be loaded" action={<Button onClick={reload}>Try again</Button>}>
          {state.message}
        </FeedbackMessage>
      )}
      {notice && (
        <FeedbackMessage tone="error" title="Policy acceptance was not saved">
          {notice}
        </FeedbackMessage>
      )}
      {state.status === "review" && (
        <>
          <PolicyTerms review={state.review} />
          {total && (
            <p className="font-semibold">
              Booking total {formatMinorUnits(total.value, total.currency)}
            </p>
          )}
          <label className="flex items-start gap-3 text-sm font-medium">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-blue-600"
              checked={checked}
              disabled={saving}
              onChange={(event) => setChecked(event.target.checked)}
            />
            <span>
              I have reviewed and accept the provider policies shown above.
            </span>
          </label>
          <Button onClick={accept} disabled={!checked} isLoading={saving}>
            {onAccepted ? "Proceed to payment" : "Accept policies"}
          </Button>
        </>
      )}
      {state.status === "accepted" && (
        <FeedbackMessage tone="success" title="Policies accepted">
          Your policy acceptance has been recorded.
        </FeedbackMessage>
      )}
      {onBack && (
        <div>
          <Button variant="outline" onClick={onBack} disabled={saving}>
            Back to booking summary
          </Button>
        </div>
      )}
    </main>
  );
}

export function BookingPaymentPolicyReview({
  bookingType,
  bookingId,
  total,
  context,
}: {
  bookingType: PolicyBookingType;
  bookingId: string;
  total?: BookingMoney;
  context?: ReactNode;
}) {
  const router = useRouter();
  return (
    <ProviderPolicyReview
      bookingType={bookingType}
      bookingId={bookingId}
      total={total}
      context={context}
      onAccepted={() =>
        router.push(`/bookings/${bookingType}/${bookingId}/payment`)
      }
    />
  );
}

function PolicyTerms({ review }: { review: BookingPolicyReview }) {
  if (review.bookingType === "hotel") {
    const { checkInTime, checkOutTime, cancellationPolicy } = review.policies;
    return (
      <Card title={review.hotelName}>
        <dl className="mb-4 space-y-1 text-sm">
          <div>
            <dt className="inline font-medium">Check-in</dt>{" "}
            <dd className="inline">{checkInTime ?? "Not configured"}</dd>
          </div>
          <div>
            <dt className="inline font-medium">Check-out</dt>{" "}
            <dd className="inline">{checkOutTime ?? "Not configured"}</dd>
          </div>
        </dl>
        <CancellationTerms
          milestone="check-in"
          tiers={cancellationPolicy.tiers.map((tier) => ({
            days: tier.daysBeforeCheckIn,
            percentage: tier.refundPercentage,
          }))}
        />
      </Card>
    );
  }

  return review.segments.map(
    ({
      direction,
      flightNumber,
      airlineName,
      cancellationPolicy,
      baggagePolicy,
    }) => (
      <Card
        key={direction}
        title={`${airlineName} · ${flightNumber}`}
        subtitle={direction === "outbound" ? "Outbound" : "Return"}
      >
        <CancellationTerms
          milestone="departure"
          tiers={cancellationPolicy.tiers.map((tier) => ({
            days: tier.daysBeforeDeparture,
            percentage: tier.refundPercentage,
          }))}
        />
        <h3 className="mt-4 font-medium">Baggage policy</h3>
        <p className="text-sm">
          {baggagePolicy.freeBaggageAllowance} free checked{" "}
          {baggagePolicy.freeBaggageAllowance === 1 ? "bag" : "bags"} per
          passenger, up to {baggagePolicy.maxWeightPerBagKg} kg per bag.
        </p>
        {baggagePolicy.maxExtraBagsPerPassenger > 0 &&
        baggagePolicy.extraBagPrice !== null &&
        baggagePolicy.currency ? (
          <p className="text-sm">
            Up to {baggagePolicy.maxExtraBagsPerPassenger} extra{" "}
            {baggagePolicy.maxExtraBagsPerPassenger === 1 ? "bag" : "bags"} per
            passenger at{" "}
            {formatMinorUnits(
              baggagePolicy.extraBagPrice,
              baggagePolicy.currency,
            )}{" "}
            per bag.
          </p>
        ) : (
          <p className="text-sm">Extra bags are unavailable.</p>
        )}
      </Card>
    ),
  );
}

function CancellationTerms({
  milestone,
  tiers,
}: {
  milestone: "departure" | "check-in";
  tiers: Array<{ days: number; percentage: number }>;
}) {
  return (
    <>
      <h3 className="font-medium">Cancellation policy</h3>
      {tiers.length > 0 ? (
        <>
          <ul className="list-disc pl-5 text-sm">
            {tiers.map(({ days, percentage }) => (
              <li key={days}>
                {percentage}% refund from {days} {days === 1 ? "day" : "days"}{" "}
                before {milestone}
              </li>
            ))}
          </ul>
          <p className="text-sm">0% refund when no tier applies.</p>
        </>
      ) : (
        <p className="text-sm">Cancellations receive a 0% refund.</p>
      )}
    </>
  );
}

function errorMessage(error: Partial<ApiError>, fallback: string) {
  return typeof error.message === "string"
    ? error.message
    : error.message?.join(" ") || fallback;
}
