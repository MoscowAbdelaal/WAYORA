'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { Container } from '../../../components/layout/container';
import { PageHeader } from '../../../components/layout/page-header';
import { Button } from '../../../components/ui/button';
import { FeedbackMessage } from '../../../components/ui/feedback-message';
import { Spinner } from '../../../components/ui/spinner';
import { TextField } from '../../../components/ui/text-field';
import { createFlight } from '../../../lib/api/flight-management';
import { listAirports } from '../../../lib/api/flights';
import { apiFieldErrors, apiStatus, flightErrorText } from '../../../lib/flights/api-errors';
import type { Airport, CreateFlightInput } from '../../../types/flights';
import { AirportPicker } from '../airport-picker';
import { RequestFailure } from './request-failure';

type Field = keyof CreateFlightInput;
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** Checks that need no server (GEN-16). Past departures, arrival order and duplicates are the backend's (GEN-13). */
export function validateNewFlight(input: CreateFlightInput): Partial<Record<Field, string>> {
  const errors: Partial<Record<Field, string>> = {};
  if (!input.flightNumber.trim()) errors.flightNumber = 'Enter the flight number.';
  else if (!/^[A-Za-z0-9]{2}\d{1,4}$/.test(input.flightNumber.trim())) errors.flightNumber = 'Use your airline code followed by 1-4 digits, e.g. MS985.';
  if (!input.departureAirport) errors.departureAirport = 'Choose the departure airport.';
  if (!input.arrivalAirport) errors.arrivalAirport = 'Choose the arrival airport.';
  else if (input.arrivalAirport === input.departureAirport) errors.arrivalAirport = 'The arrival airport must be different from the departure airport.';
  if (!input.departureTime) errors.departureTime = 'Enter the local departure date and time.';
  else if (!LOCAL_DATE_TIME.test(input.departureTime)) errors.departureTime = 'Enter the departure as a date and time.';
  if (!input.arrivalTime) errors.arrivalTime = 'Enter the local arrival date and time.';
  else if (!LOCAL_DATE_TIME.test(input.arrivalTime)) errors.arrivalTime = 'Enter the arrival as a date and time.';
  return errors;
}

/** Create a flight for the moderator's own airline (FLT-03). No airline id is sent; the backend derives it. */
export function CreateFlightForm() {
  const router = useRouter();
  const [airports, setAirports] = useState<Airport[] | null>(null);
  const [airportsError, setAirportsError] = useState<unknown>(null);
  const [form, setForm] = useState<CreateFlightInput>({ flightNumber: '', departureAirport: '', arrivalAirport: '', departureTime: '', arrivalTime: '' });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [failure, setFailure] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listAirports()
      .then((list) => {
        if (!cancelled) setAirports(list);
      })
      .catch((error: unknown) => {
        if (!cancelled) setAirportsError(error);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const zoneOf = (code: string) => airports?.find((airport) => airport.iata_code === code)?.time_zone;
  const originCityId = airports?.find((airport) => airport.iata_code === form.departureAirport)?.city_id;

  function update(field: Field, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFailure(null);
    const input = { ...form, flightNumber: form.flightNumber.trim().toUpperCase() };
    const found = validateNewFlight(input);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      document.getElementById(`new-flight-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    setSaving(true);
    try {
      const flight = await createFlight(input);
      router.push(`/flights/manage/${encodeURIComponent(flight.id)}?created=1`);
    } catch (error) {
      const fieldErrors = apiFieldErrors(error) as Partial<Record<Field, string>>;
      setErrors(fieldErrors);
      // Field errors (400, and the 409 duplicate flight number) are shown on their fields; the rest as a message.
      if (Object.keys(fieldErrors).length === 0 || ![400, 409].includes(apiStatus(error) ?? 0)) setFailure(error);
      setSaving(false);
    }
  }

  return (
    <Container className="max-w-3xl space-y-6 py-8">
      <nav aria-label="Breadcrumb"><Link href="/flights/manage" className="text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">← Your flights</Link></nav>
      <PageHeader title="Create a flight" description="The flight is created for your assigned airline with status Scheduled. Add cabins next so it can be sold." />
      {airportsError ? (
        <FeedbackMessage tone="error" title="Airports could not be loaded">{flightErrorText(airportsError)} Refresh the page to try again.</FeedbackMessage>
      ) : !airports ? (
        <div className="flex justify-center py-12"><Spinner label="Loading airports…" /></div>
      ) : (
        <form onSubmit={submit} noValidate aria-label="Create flight" className="space-y-5 rounded-xl border border-zinc-200 bg-surface p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <TextField id="new-flight-flightNumber" label="Flight number" value={form.flightNumber} onChange={(event) => update('flightNumber', event.target.value)} error={errors.flightNumber} hint="Your airline code followed by 1-4 digits, e.g. MS985." autoComplete="off" required />
          <div className="grid gap-4 md:grid-cols-2">
            <AirportPicker id="new-flight-departureAirport" name="departureAirport" label="Departure airport" airports={airports} value={form.departureAirport} onChange={(code) => update('departureAirport', code)} error={errors.departureAirport} />
            <AirportPicker id="new-flight-arrivalAirport" name="arrivalAirport" label="Arrival airport" airports={airports} value={form.arrivalAirport} onChange={(code) => update('arrivalAirport', code)} error={errors.arrivalAirport} excludeCityId={originCityId} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <TextField
              id="new-flight-departureTime"
              type="datetime-local"
              label="Departure (local time at departure airport)"
              value={form.departureTime}
              onChange={(event) => update('departureTime', event.target.value)}
              error={errors.departureTime}
              hint={form.departureAirport ? `Time zone: ${zoneOf(form.departureAirport)} (${form.departureAirport}). Must be in the future.` : 'Choose the departure airport to see its time zone.'}
              required
            />
            <TextField
              id="new-flight-arrivalTime"
              type="datetime-local"
              label="Arrival (local time at arrival airport)"
              value={form.arrivalTime}
              onChange={(event) => update('arrivalTime', event.target.value)}
              error={errors.arrivalTime}
              hint={form.arrivalAirport ? `Time zone: ${zoneOf(form.arrivalAirport)} (${form.arrivalAirport}). Must be after the departure in UTC.` : 'Choose the arrival airport to see its time zone.'}
              required
            />
          </div>
          {failure !== null && <RequestFailure error={failure} />}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" isLoading={saving}>Create flight</Button>
            <Link href="/flights/manage" className="inline-flex min-h-10 items-center rounded-lg px-4 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800">Cancel</Link>
          </div>
        </form>
      )}
    </Container>
  );
}
