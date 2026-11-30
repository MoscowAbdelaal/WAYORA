"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { FeedbackMessage } from "../../components/ui/feedback-message";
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
  return <main className="mx-auto w-full max-w-3xl space-y-5 px-4 py-10"><h1 className="text-3xl font-bold">Passenger details</h1><p>Enter the details for each traveler. Extra baggage fees and availability are confirmed by the booking service in your summary.</p>{error && <FeedbackMessage tone="error" title="Check passenger details">{error}</FeedbackMessage>}<form onSubmit={submit} noValidate className="space-y-4">{travelers.map((traveler, i) => <Card key={i} title={`Passenger ${i + 1}`} className="grid gap-4 sm:grid-cols-2"><label className="space-y-1">First name<input required autoComplete="given-name" value={traveler.firstName} onChange={(e) => update(i, "firstName", e.target.value)} className="w-full rounded-md border p-3" /></label><label className="space-y-1">Last name<input required autoComplete="family-name" value={traveler.lastName} onChange={(e) => update(i, "lastName", e.target.value)} className="w-full rounded-md border p-3" /></label><label className="space-y-1">Email<input required type="email" autoComplete="email" value={traveler.email} onChange={(e) => update(i, "email", e.target.value)} className="w-full rounded-md border p-3" /></label><label className="space-y-1">Extra bags<input type="number" min="0" step="1" value={traveler.extraBags} onChange={(e) => update(i, "extraBags", e.target.value)} className="w-full rounded-md border p-3" /><span className="block text-sm text-zinc-600">The airline baggage policy sets the available limit and fee.</span></label></Card>)}<Button type="submit">Review booking summary</Button></form></main>;
}
