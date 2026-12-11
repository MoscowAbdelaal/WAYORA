"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { Container } from "../../components/layout/container";
import { PageHeader } from "../../components/layout/page-header";
import { NumberStepper } from "../../components/ui/number-stepper";
import { TextField } from "../../components/ui/text-field";
import { saveFlightBookingDraft } from "../../lib/booking-draft";
import type { FlightBookingDraftPassenger, FlightBookingTripType } from "../../types/booking-summary";

type Selection = { tripType: FlightBookingTripType; flightId: string; cabinId: string; returnFlightId?: string; returnCabinId?: string; passengers: number };
type Traveler = FlightBookingDraftPassenger;

export function PassengerDetails({ selection }: { selection: Selection }) {
  const router = useRouter();
  const [travelers, setTravelers] = useState<Traveler[]>(() => Array.from({ length: selection.passengers }, () => ({ firstName: "", lastName: "", email: "", extraBags: 0 })));
  const [error, setError] = useState("");
  function update(index: number, field: keyof Traveler, value: string) {
    setTravelers((current) => current.map((traveler, i) => i === index ? { ...traveler, [field]: field === "extraBags" ? Number(value) : value } : traveler));
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid = travelers.findIndex((p) => !p.firstName.trim() || !p.lastName.trim() || !/^\S+@\S+\.\S+$/.test(p.email.trim()) || !Number.isInteger(p.extraBags) || p.extraBags < 0);
    if (invalid >= 0) { setError(`Check passenger ${invalid + 1}: enter a first name, last name, valid email, and a whole number of extra bags.`); return; }
    setError("");
    saveFlightBookingDraft({ tripType: selection.tripType, flightId: selection.flightId, cabinId: selection.cabinId, ...(selection.tripType === "round-trip" ? { returnFlightId: selection.returnFlightId, returnCabinId: selection.returnCabinId } : {}), passengers: travelers.map((p) => ({ ...p, firstName: p.firstName.trim(), lastName: p.lastName.trim(), email: p.email.trim() })) });
    router.push("/flight-bookings/summary");
  }
  return (
    <Container className="py-10">
      <div className="mx-auto w-full max-w-3xl">
        <PageHeader
          title="Passenger details"
          description="Enter each traveler’s details. Baggage limits and fees are confirmed in your booking summary."
        />
        {error && <div className="mb-5"><FeedbackMessage tone="error" title="Check passenger details">{error}</FeedbackMessage></div>}
        <form onSubmit={submit} noValidate>
          <Card className="space-y-5">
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
                />
                <TextField
                  id={`passenger-${i + 1}-last-name`}
                  label="Last name"
                  autoComplete="family-name"
                  required
                  value={traveler.lastName}
                  onChange={(event) => update(i, "lastName", event.target.value)}
                />
                <TextField
                  id={`passenger-${i + 1}-email`}
                  label="Email"
                  type="email"
                  autoComplete="email"
                  required
                  value={traveler.email}
                  onChange={(event) => update(i, "email", event.target.value)}
                />
                <NumberStepper
                  id={`passenger-${i + 1}-extra-bags`}
                  name={`passenger-${i + 1}-extra-bags`}
                  label="Extra bags"
                  min={0}
                  value={String(traveler.extraBags)}
                  onChange={(value) => update(i, "extraBags", value)}
                  hint="The airline baggage policy sets the available limit and fee."
                />
              </fieldset>
            ))}
            <div className="flex justify-end border-t border-line pt-5">
              <Button type="submit" size="lg" className="w-full sm:w-auto">Review booking summary</Button>
            </div>
          </Card>
        </form>
      </div>
    </Container>
  );
}
