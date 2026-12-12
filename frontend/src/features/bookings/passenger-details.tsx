"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { Container } from "../../components/layout/container";
import { PageHeader } from "../../components/layout/page-header";
import { NumberStepper } from "../../components/ui/number-stepper";
import { TextField } from "../../components/ui/text-field";
import { saveFlightBookingDraft } from "../../lib/booking-draft";
import { getFlightBookingSummary } from "../../lib/api/bookings";
import { apiFieldErrors } from "../../lib/api/field-errors";
import type { ApiError } from "../../types/api";
import type { FlightBookingDraftPassenger, FlightBookingTripType } from "../../types/booking-summary";

type Selection = { tripType: FlightBookingTripType; flightId: string; cabinId: string; returnFlightId?: string; returnCabinId?: string; passengers: number };
type Traveler = FlightBookingDraftPassenger;
type TravelerFieldErrors = Partial<Record<keyof Traveler, string>>;

export function PassengerDetails({ selection }: { selection: Selection }) {
  const router = useRouter();
  const [travelers, setTravelers] = useState<Traveler[]>(() => Array.from({ length: selection.passengers }, () => ({ firstName: "", lastName: "", email: "", extraBags: 0 })));
  const [errors, setErrors] = useState<TravelerFieldErrors[]>(() => Array.from({ length: selection.passengers }, () => ({})));
  const [checking, setChecking] = useState(false);
  const [formError, setFormError] = useState("");
  function update(index: number, field: keyof Traveler, value: string) {
    setTravelers((current) => current.map((traveler, i) => i === index ? { ...traveler, [field]: field === "extraBags" ? Number(value) : value } : traveler));
    setErrors((current) => current.map((passengerErrors, i) => i === index ? { ...passengerErrors, [field]: undefined } : passengerErrors));
    setFormError("");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = travelers.map((passenger) => ({
      firstName: passenger.firstName.trim() ? undefined : "Enter a first name.",
      lastName: passenger.lastName.trim() ? undefined : "Enter a last name.",
      email: /^\S+@\S+\.\S+$/.test(passenger.email.trim()) ? undefined : "Enter a valid email address.",
      extraBags: Number.isInteger(passenger.extraBags) && passenger.extraBags >= 0
        ? undefined
        : "Enter a whole number of bags (0 or more).",
    }));
    setErrors(nextErrors);
    if (nextErrors.some((passengerErrors) => Object.values(passengerErrors).some(Boolean))) return;
    const draft = { tripType: selection.tripType, flightId: selection.flightId, cabinId: selection.cabinId, ...(selection.tripType === "round-trip" ? { returnFlightId: selection.returnFlightId, returnCabinId: selection.returnCabinId } : {}), passengers: travelers.map((p) => ({ ...p, firstName: p.firstName.trim(), lastName: p.lastName.trim(), email: p.email.trim() })) };
    setChecking(true);
    setFormError("");
    try {
      await getFlightBookingSummary(draft);
      saveFlightBookingDraft(draft);
      router.push("/flight-bookings/summary");
    } catch (error) {
      const apiError = error as Partial<ApiError>;
      const matched = Object.entries(apiFieldErrors(error)).flatMap(([path, message]) => {
        const fieldMatch = /^passengers\.(\d+)\.(firstName|lastName|email|extraBags)$/.exec(path);
        if (!fieldMatch) return [];
        const index = Number(fieldMatch[1]);
        if (index < 0 || index >= travelers.length) return [];
        return [{ index, field: fieldMatch[2] as keyof Traveler, message }];
      });
      if (matched.length) {
        setErrors((current) => current.map((passengerErrors, index) => matched
          .filter((item) => item.index === index)
          .reduce((result, item) => ({ ...result, [item.field]: item.message }), passengerErrors)));
      } else {
        setFormError(Array.isArray(apiError.message)
          ? apiError.message.join(" ")
          : apiError.message || "We could not validate these booking details. Please try again.");
      }
    } finally {
      setChecking(false);
    }
  }
  return (
    <Container className="py-10">
      <div className="mx-auto w-full max-w-3xl">
        <PageHeader
          title="Passenger details"
          description="Enter each traveler’s details. Baggage limits and fees are confirmed in your booking summary."
        />
        <form onSubmit={submit} noValidate>
          <Card className="space-y-5">
            {formError && <p role="alert" className="text-sm text-danger">{formError}</p>}
            {travelers.map((traveler, i) => (
              <fieldset
                key={i}
                className="grid min-w-0 gap-x-6 gap-y-5 border-b border-line py-5 first:pt-0 last:border-b-0 last:pb-0 sm:grid-cols-2"
              >
                <legend className="px-0 pb-1 font-semibold text-foreground">Passenger {i + 1}</legend>
                <TextField
                  id={`passenger-${i + 1}-first-name`}
                  label="First name"
                  autoComplete="given-name"
                  required
                  value={traveler.firstName}
                  onChange={(event) => update(i, "firstName", event.target.value)}
                  error={errors[i]?.firstName}
                />
                <TextField
                  id={`passenger-${i + 1}-last-name`}
                  label="Last name"
                  autoComplete="family-name"
                  required
                  value={traveler.lastName}
                  onChange={(event) => update(i, "lastName", event.target.value)}
                  error={errors[i]?.lastName}
                />
                <TextField
                  id={`passenger-${i + 1}-email`}
                  label="Email"
                  type="email"
                  autoComplete="email"
                  required
                  value={traveler.email}
                  onChange={(event) => update(i, "email", event.target.value)}
                  error={errors[i]?.email}
                />
                <NumberStepper
                  id={`passenger-${i + 1}-extra-bags`}
                  name={`passenger-${i + 1}-extra-bags`}
                  label="Extra bags"
                  min={0}
                  value={String(traveler.extraBags)}
                  onChange={(value) => update(i, "extraBags", value)}
                  hint="The airline baggage policy sets the available limit and fee."
                  error={errors[i]?.extraBags}
                />
              </fieldset>
            ))}
            <div className="flex justify-end border-t border-line pt-5">
              <Button type="submit" size="lg" className="w-full sm:w-auto" isLoading={checking}>
                {checking ? "Checking booking details..." : "Review booking summary"}
              </Button>
            </div>
          </Card>
        </form>
      </div>
    </Container>
  );
}
