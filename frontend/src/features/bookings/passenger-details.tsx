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
type Traveler = Omit<FlightBookingDraftPassenger, "extraBagWeightsKg"> & { extraBagWeightsKg: string[] };
type TravelerField = "firstName" | "lastName" | "email" | "dateOfBirth" | "passportOrIdNumber" | "extraBags";
type TravelerFieldErrors = Partial<Record<TravelerField, string>> & { extraBagWeightsKg?: (string | undefined)[] };

const emptyTraveler = (): Traveler => ({
  firstName: "",
  lastName: "",
  email: "",
  dateOfBirth: "",
  passportOrIdNumber: "",
  extraBags: 0,
  extraBagWeightsKg: [],
});

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function PassengerDetails({ selection }: { selection: Selection }) {
  const router = useRouter();
  const [travelers, setTravelers] = useState<Traveler[]>(() => Array.from({ length: selection.passengers }, emptyTraveler));
  const [errors, setErrors] = useState<TravelerFieldErrors[]>(() => Array.from({ length: selection.passengers }, () => ({})));
  const [checking, setChecking] = useState(false);
  const [formError, setFormError] = useState("");

  function update(index: number, field: TravelerField, value: string) {
    setTravelers((current) => current.map((traveler, i) => {
      if (i !== index) return traveler;
      if (field === "extraBags") {
        const extraBags = Number(value);
        return {
          ...traveler,
          extraBags,
          extraBagWeightsKg: Array.from({ length: Number.isSafeInteger(extraBags) && extraBags > 0 ? extraBags : 0 }, (_, bagIndex) => traveler.extraBagWeightsKg[bagIndex] ?? ""),
        };
      }
      return { ...traveler, [field]: value };
    }));
    setErrors((current) => current.map((passengerErrors, i) => {
      if (i !== index) return passengerErrors;
      return {
        ...passengerErrors,
        [field]: undefined,
        ...(field === "extraBags" ? { extraBagWeightsKg: undefined } : {}),
      };
    }));
    setFormError("");
  }

  function updateBagWeight(index: number, bagIndex: number, value: string) {
    setTravelers((current) => current.map((traveler, i) => i === index
      ? { ...traveler, extraBagWeightsKg: traveler.extraBagWeightsKg.map((weight, j) => j === bagIndex ? value : weight) }
      : traveler));
    setErrors((current) => current.map((passengerErrors, i) => {
      if (i !== index || !passengerErrors.extraBagWeightsKg) return passengerErrors;
      return { ...passengerErrors, extraBagWeightsKg: passengerErrors.extraBagWeightsKg.map((message, j) => j === bagIndex ? undefined : message) };
    }));
    setFormError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = travelers.map((passenger) => ({
      firstName: passenger.firstName.trim() ? undefined : "Enter a first name.",
      lastName: passenger.lastName.trim() ? undefined : "Enter a last name.",
      email: /^\S+@\S+\.\S+$/.test(passenger.email.trim()) ? undefined : "Enter a valid email address.",
      dateOfBirth: isCalendarDate(passenger.dateOfBirth) ? undefined : "Enter a valid date of birth.",
      passportOrIdNumber: passenger.passportOrIdNumber.trim() ? undefined : "Enter a passport or ID number.",
      extraBags: Number.isInteger(passenger.extraBags) && passenger.extraBags >= 0
        ? undefined
        : "Enter a whole number of bags (0 or more).",
      extraBagWeightsKg: passenger.extraBagWeightsKg.map((weight) =>
        Number.isFinite(Number(weight)) && Number(weight) > 0 ? undefined : "Enter a weight greater than 0 kg."),
    }));
    setErrors(nextErrors);
    if (nextErrors.some((passengerErrors) => Object.values(passengerErrors).some((error) => Array.isArray(error) ? error.some(Boolean) : Boolean(error)))) return;

    const draft: FlightBookingDraftPassenger[] = travelers.map((passenger) => ({
      ...passenger,
      firstName: passenger.firstName.trim(),
      lastName: passenger.lastName.trim(),
      email: passenger.email.trim(),
      passportOrIdNumber: passenger.passportOrIdNumber.trim(),
      extraBagWeightsKg: passenger.extraBagWeightsKg.map(Number),
    }));
    const bookingDraft = {
      tripType: selection.tripType,
      flightId: selection.flightId,
      cabinId: selection.cabinId,
      ...(selection.tripType === "round-trip" ? { returnFlightId: selection.returnFlightId, returnCabinId: selection.returnCabinId } : {}),
      passengers: draft,
    };
    setChecking(true);
    setFormError("");
    try {
      await getFlightBookingSummary(bookingDraft);
      saveFlightBookingDraft(bookingDraft);
      router.push("/flight-bookings/summary");
    } catch (error) {
      const apiError = error as Partial<ApiError>;
      const matched = Object.entries(apiFieldErrors(error)).flatMap(([path, message]) => {
        const fieldMatch = /^passengers\.(\d+)\.(firstName|lastName|email|dateOfBirth|passportOrIdNumber|extraBags|extraBagWeightsKg)(?:\.(\d+))?$/.exec(path);
        if (!fieldMatch) return [];
        const index = Number(fieldMatch[1]);
        if (index < 0 || index >= travelers.length) return [];
        return [{ index, field: fieldMatch[2], bagIndex: fieldMatch[3] === undefined ? undefined : Number(fieldMatch[3]), message }];
      });
      if (matched.length) {
        setErrors((current) => current.map((passengerErrors, index) => matched
          .filter((item) => item.index === index)
          .reduce((result, item) => item.field === "extraBagWeightsKg"
            ? { ...result, extraBagWeightsKg: item.bagIndex === undefined
              ? [item.message]
              : (result.extraBagWeightsKg ?? []).map((value, bagIndex) => bagIndex === item.bagIndex ? item.message : value) }
            : { ...result, [item.field]: item.message }, passengerErrors)));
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
          description="Enter each traveler’s identity details and any extra bag weights. The airline’s bag-count and per-bag limits are checked before you continue."
        />
        <form onSubmit={submit} noValidate>
          <Card className="space-y-5">
            {formError && <p role="alert" className="text-sm text-danger">{formError}</p>}
            {travelers.map((traveler, i) => (
              <fieldset key={i} className="grid min-w-0 gap-x-6 gap-y-5 border-b border-line py-5 first:pt-0 last:border-b-0 last:pb-0 sm:grid-cols-2">
                <legend className="px-0 pb-1 font-semibold text-foreground">Passenger {i + 1}</legend>
                <TextField id={`passenger-${i + 1}-first-name`} label="First name" autoComplete="given-name" required value={traveler.firstName} onChange={(event) => update(i, "firstName", event.target.value)} error={errors[i]?.firstName} />
                <TextField id={`passenger-${i + 1}-last-name`} label="Last name" autoComplete="family-name" required value={traveler.lastName} onChange={(event) => update(i, "lastName", event.target.value)} error={errors[i]?.lastName} />
                <TextField id={`passenger-${i + 1}-email`} label="Email" type="email" autoComplete="email" required value={traveler.email} onChange={(event) => update(i, "email", event.target.value)} error={errors[i]?.email} />
                <TextField id={`passenger-${i + 1}-date-of-birth`} label="Date of birth" type="date" autoComplete="bday" required value={traveler.dateOfBirth} onChange={(event) => update(i, "dateOfBirth", event.target.value)} error={errors[i]?.dateOfBirth} />
                <TextField id={`passenger-${i + 1}-passport-or-id`} label="Passport or ID number" autoComplete="off" required value={traveler.passportOrIdNumber} onChange={(event) => update(i, "passportOrIdNumber", event.target.value)} error={errors[i]?.passportOrIdNumber} />
                <NumberStepper id={`passenger-${i + 1}-extra-bags`} name={`passenger-${i + 1}-extra-bags`} label="Extra bags" min={0} value={String(traveler.extraBags)} onChange={(value) => update(i, "extraBags", value)} hint="The airline sets the maximum number of bags per passenger." error={errors[i]?.extraBags} />
                {traveler.extraBagWeightsKg.map((weight, bagIndex) => (
                  <TextField
                    key={bagIndex}
                    id={`passenger-${i + 1}-extra-bag-${bagIndex + 1}-weight`}
                    label={`Extra bag ${bagIndex + 1} weight (kg)`}
                    type="number"
                    min={0.01}
                    step="any"
                    inputMode="decimal"
                    required
                    value={weight}
                    onChange={(event) => updateBagWeight(i, bagIndex, event.target.value)}
                    error={errors[i]?.extraBagWeightsKg?.[bagIndex] || errors[i]?.extraBagWeightsKg?.[0]}
                    hint="The airline’s per-bag weight limit is checked before you continue."
                  />
                ))}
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
