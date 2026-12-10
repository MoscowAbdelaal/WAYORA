'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { TextField } from '../../components/ui/text-field';
import { CabinClassSelect } from '../../components/ui/reference-pickers';
import { NumberStepper } from '../../components/ui/number-stepper';
import {
  CRITERIA_FIELDS,
  flightSearchHref,
  REFINEMENT_FIELDS,
  validateFlightSearch,
  type FlightSearchField,
  type FlightSearchValues,
} from '../../lib/flights/search-query';
import type { Airport } from '../../types/flights';
import { AirportPicker } from './airport-picker';

type Errors = Partial<Record<FlightSearchField, string>>;

/**
 * One-way / round-trip search form (FLT-11, FLT-12(a)). Validates before navigating (GEN-16) and shows the
 * backend's field errors passed in by the page (GEN-02). A new search keeps the active refinements but resets the
 * pages and the round-trip outbound choice. It is a real GET form, so it also submits without JavaScript.
 */
export function FlightSearchForm({
  airports,
  values,
  errors: initialErrors,
}: {
  airports: Airport[];
  values: FlightSearchValues;
  errors: Errors;
}) {
  const router = useRouter();
  const [isNavigating, startNavigation] = useTransition();
  const [form, setForm] = useState({
    tripType: values.tripType === 'round-trip' ? 'round-trip' : 'one-way',
    departureAirport: values.departureAirport,
    arrivalAirport: values.arrivalAirport,
    departureDate: values.departureDate,
    returnDate: values.returnDate,
    passengers: values.passengers || '1',
    cabinType: values.cabinType,
  });
  const [errors, setErrors] = useState<Errors>(initialErrors);
  const roundTrip = form.tripType === 'round-trip';
  const origin = airports.find((airport) => airport.iata_code === form.departureAirport);
  const destination = airports.find((airport) => airport.iata_code === form.arrivalAirport);

  function update(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: FlightSearchValues = {
      ...values,
      ...form,
      returnDate: roundTrip ? form.returnDate : '',
      page: '',
      returnPage: '',
      outboundFlightId: '',
      outboundCabinId: '',
    };
    const found = validateFlightSearch(next);
    const criteriaErrors = Object.fromEntries(Object.entries(found).filter(([field]) => (CRITERIA_FIELDS as readonly string[]).includes(field)));
    setErrors(found);
    if (Object.keys(found).length > 0) {
      const first = Object.keys(criteriaErrors)[0] ?? Object.keys(found)[0];
      document.getElementById(`flight-search-${first}`)?.focus();
      return;
    }
    startNavigation(() => router.push(flightSearchHref(next)));
  }

  return (
    <form method="get" action="/flights/search" onSubmit={submit} noValidate aria-label="Flight search" className="space-y-5 rounded-xl border border-zinc-200 bg-surface p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <fieldset className="flex flex-wrap gap-4">
        <legend className="sr-only">Trip type</legend>
        {(['one-way', 'round-trip'] as const).map((type) => (
          <label key={type} className="inline-flex items-center gap-2 text-sm font-medium text-zinc-800 dark:text-zinc-200">
            <input
              type="radio"
              name="tripType"
              value={type}
              checked={form.tripType === type}
              onChange={() => update('tripType', type)}
              className="h-4 w-4 accent-blue-600"
            />
            {type === 'one-way' ? 'One-way' : 'Round trip'}
          </label>
        ))}
      </fieldset>

      <div className="grid items-start gap-4 md:grid-cols-[1fr_auto_1fr]">
        <AirportPicker
          id="flight-search-departureAirport"
          name="departureAirport"
          label="From"
          airports={airports}
          value={form.departureAirport}
          onChange={(code) => update('departureAirport', code)}
          error={errors.departureAirport}
        />
        <Button type="button" variant="outline" aria-label="Swap departure and arrival" onClick={() => { const from = form.departureAirport; const to = form.arrivalAirport; update('departureAirport', to); update('arrivalAirport', from); }} className="min-h-11 md:mt-[26px]">⇄<span className="sr-only">Swap route</span></Button>
        <AirportPicker
          id="flight-search-arrivalAirport"
          name="arrivalAirport"
          label="To"
          airports={airports}
          value={form.arrivalAirport}
          onChange={(code) => update('arrivalAirport', code)}
          error={errors.arrivalAirport}
          excludeCityId={origin?.city_id}
        />
      </div>

      <div className={`grid items-start gap-4 sm:grid-cols-2 ${roundTrip ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        <TextField
          id="flight-search-departureDate"
          name="departureDate"
          type="date"
          min={new Date().toISOString().slice(0, 10)}
          max="2027-12-31"
          label="Departure date"
          value={form.departureDate}
          onChange={(event) => update('departureDate', event.target.value)}
          error={errors.departureDate}
          hint={origin ? `Local date at ${origin.iata_code} (${origin.time_zone}).` : 'Local date at the departure airport.'}
          required
        />
        {roundTrip && (
          <TextField
            id="flight-search-returnDate"
            name="returnDate"
            type="date"
            label="Return date"
            value={form.returnDate}
            min={form.departureDate || undefined}
            max="2027-12-31"
            onChange={(event) => update('returnDate', event.target.value)}
            error={errors.returnDate}
            hint={destination ? `Local date at ${destination.iata_code} (${destination.time_zone}).` : 'Local date at the arrival airport.'}
            required
          />
        )}
        <NumberStepper id="flight-search-passengers" name="passengers" label="Passengers (seats)" value={form.passengers} onChange={(value) => update('passengers', value)} min={1} max={9} error={errors.passengers} hint="Every passenger needs a seat; separate child and infant fares are not offered by search yet." />
        <CabinClassSelect id="flight-search-cabinType" name="cabinType" label="Cabin class" value={form.cabinType} onChange={(value) => update('cabinType', value)} includeAny error={errors.cabinType} />
      </div>

      {/* Refinements stay active across new searches (FLT-15); they are edited in the results panel. */}
      {REFINEMENT_FIELDS.filter((field) => field !== 'cabinType').map((field) => (values[field] ? <input key={field} type="hidden" name={field} value={values[field]} /> : null))}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {Object.entries(errors).some(([field, message]) => message && (CRITERIA_FIELDS as readonly string[]).includes(field)) && (
          <p className="text-sm text-danger" role="status">Fix the highlighted fields to search.</p>
        )}
        <Button type="submit" disabled={isNavigating} isLoading={isNavigating} className="ml-auto">{isNavigating ? 'Searching…' : 'Search flights'}</Button>
      </div>
    </form>
  );
}
