"use client";

import { Card } from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import { formatAirportLocalTime, formatMinorUnits } from "../../lib/utils/flight-format";
import type { FlightBookingSummary } from "../../types/booking-summary";

interface BookingSummaryViewProps {
  summary: FlightBookingSummary;
  onBack: () => void;
  onReviewPolicies: () => void;
  creatingHold?: boolean;
  holdError?: string;
  seatSelectionComplete?: boolean;
  airportTimeZones?: Readonly<Record<string, string>>;
}
export function BookingSummaryView({
  summary,
  onBack,
  onReviewPolicies,
  creatingHold,
  holdError,
  seatSelectionComplete = false,
  airportTimeZones = {},
}: BookingSummaryViewProps) {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <header>
        <p className="text-sm font-medium uppercase tracking-wide text-blue-700 dark:text-blue-300">
          Booking review
        </p>
        <h1 className="mt-1 text-3xl font-bold text-zinc-900 dark:text-zinc-50">
          Review your flight booking
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Check every flight, passenger, baggage selection, and charge before
          payment.
        </p>
      </header>

      <section aria-labelledby="flight-summary-heading" className="space-y-4">
        <h2 id="flight-summary-heading" className="text-xl font-semibold">
          Flight information
        </h2>
        {summary.segments.map((segment) => (
          <Card
            key={segment.direction}
            title={
              segment.direction === "outbound"
                ? "Outbound flight"
                : "Return flight"
            }
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="font-semibold">
                  {segment.flight.airline.name} ({segment.flight.airline.code})
                  · {segment.flight.flightNumber}
                </p>
                <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">
                  {segment.flight.departureAirport} →{" "}
                  {segment.flight.arrivalAirport}
                </p>
                <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                  Departure:{" "}
                  <time dateTime={segment.flight.departureTime}>
                    {formatAirportLocalTime(segment.flight.departureTime, segment.flight.departureAirport, airportTimeZones)}
                  </time>
                </p>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Arrival:{" "}
                  <time dateTime={segment.flight.arrivalTime}>
                    {formatAirportLocalTime(segment.flight.arrivalTime, segment.flight.arrivalAirport, airportTimeZones)}
                  </time>
                </p>
              </div>
              <div className="sm:text-right">
                <p className="font-medium">{segment.cabin.type}</p>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {formatMinorUnits(
                    segment.cabin.pricePerPassenger.value,
                    segment.cabin.pricePerPassenger.currency,
                  )}{" "}
                  per passenger
                </p>
                <p className="mt-1 font-medium">
                  Flight fare:{" "}
                  {formatMinorUnits(segment.fare.value, segment.fare.currency)}
                </p>
              </div>
            </div>
            <div className="mt-4 border-t border-zinc-200 pt-3 dark:border-zinc-800">
              <h3 className="font-medium">Extra baggage</h3>
              <ul className="mt-2 space-y-1 text-sm text-zinc-700 dark:text-zinc-300">
                {segment.extraBaggage.passengers.map((passenger) => (
                  <li
                    key={passenger.passengerIndex}
                    className="flex justify-between gap-4"
                  >
                    <span>
                      {passenger.firstName} {passenger.lastName}:{" "}
                      {passenger.bags}{" "}
                      {passenger.bags === 1 ? "extra bag" : "extra bags"}
                      {(passenger.weightsKg?.length ?? 0) > 0 && ` · ${passenger.weightsKg!.map((weight) => `${weight} kg`).join(", ")}`}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-right text-sm font-medium">
                Segment baggage fees:{" "}
                {formatMinorUnits(
                  segment.extraBaggage.value,
                  segment.extraBaggage.currency,
                )}
              </p>
            </div>
          </Card>
        ))}
      </section>

      <Card
        title="Passengers"
        subtitle={`${summary.passengers.length} ${summary.passengers.length === 1 ? "passenger" : "passengers"}`}
      >
        <ol className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {summary.passengers.map((passenger, index) => (
            <li
              key={`${passenger.email}-${index}`}
              className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
            >
              <div>
                <p className="font-medium">
                  {passenger.firstName} {passenger.lastName}
                </p>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {passenger.email}
                </p>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {passenger.extraBags}{" "}
                  {passenger.extraBags === 1 ? "extra bag" : "extra bags"}{" "}
                  selected per segment
                </p>
                {passenger.extraBagWeightsKg.length > 0 && (
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    Bag weights: {passenger.extraBagWeightsKg.map((weight) => `${weight} kg`).join(", ")}
                  </p>
                )}
              </div>
              <p className="text-sm font-medium">
                Baggage fees:{" "}
                {formatMinorUnits(
                  passenger.baggageFee.value,
                  passenger.baggageFee.currency,
                )}
              </p>
            </li>
          ))}
        </ol>
      </Card>

      <Card title="Price breakdown">
        <dl className="space-y-2 text-sm">
          <PriceRow label="Flight fares" amount={summary.priceBreakdown.fare} />
          <PriceRow
            label="Extra baggage"
            amount={summary.priceBreakdown.extraBaggage}
          />
          <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <PriceRow
              label="Final booking total"
              amount={summary.priceBreakdown.total}
              strong
            />
          </div>
        </dl>
        <p className="mt-3 text-xs text-zinc-500">
          Totals are calculated by WAYORA and shown in{" "}
          {summary.priceBreakdown.total.currency}.
        </p>
      </Card>

      {holdError && (
        <p role="alert" className="text-red-700 dark:text-red-300">
          {holdError}
        </p>
      )}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <Button
          type="button"
          variant="secondary"
          onClick={onBack}
          disabled={creatingHold}
        >
          Back to passenger details
        </Button>
        <Button
          type="button"
          onClick={onReviewPolicies}
          isLoading={creatingHold}
        >
          {seatSelectionComplete ? "Review provider policies" : "Continue to seat selection"}
        </Button>
      </div>
    </div>
  );
}

function PriceRow({
  label,
  amount,
  strong = false,
}: {
  label: string;
  amount: { value: number; currency: string };
  strong?: boolean;
}) {
  return (
    <div
      className={`flex justify-between gap-4 ${strong ? "text-base font-bold text-zinc-950 dark:text-zinc-50" : "text-zinc-700 dark:text-zinc-300"}`}
    >
      <dt>{label}</dt>
      <dd>{formatMinorUnits(amount.value, amount.currency)}</dd>
    </div>
  );
}
