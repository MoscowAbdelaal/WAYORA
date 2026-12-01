'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { TextField } from '../../components/ui/text-field';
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
  const [form, setForm] = useState({
    tripType: values.tripType === 'round-trip' ? 'round-trip' : 'one-way',
    departureAirport: values.departureAirport,
    arrivalAirport: values.arrivalAirport,
    departureDate: values.departureDate,
    returnDate: values.returnDate,
    passengers: values.passengers || '1',
  });
  const [errors, setErrors] = useState<Errors>(initialErrors);
  const roundTrip = form.tripType === 'round-trip';
  const origin = airports.find((airport) => airport.iata_code === form.departureAirport);
  const destination = airports.find((airport) => airport.iata_code === form.arrivalAirport);

  function update(field: (typeof CRITERIA_FIELDS)[number], value: string) {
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
    router.push(flightSearchHref(next));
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

      <div className="grid gap-4 md:grid-cols-2">
        <AirportPicker
          id="flight-search-departureAirport"
          name="departureAirport"
          label="From"
          airports={airports}
          value={form.departureAirport}
          onChange={(code) => update('departureAirport', code)}
          error={errors.departureAirport}
        />
        <AirportPicker
          id="flight-search-arrivalAirport"
          name="arrivalAirport"
          label="To"
          airports={airports}
          value={form.arrivalAirport}
          onChange={(code) => update('arrivalAirport', code)}
          error={errors.arrivalAirport}
        />
      </div>

      <div className={`grid gap-4 sm:grid-cols-2 ${roundTrip ? 'lg:grid-cols-3' : ''}`}>
        <TextField
          id="flight-search-departureDate"
          name="departureDate"
          type="date"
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
            onChange={(event) => update('returnDate', event.target.value)}
            error={errors.returnDate}
            hint={destination ? `Local date at ${destination.iata_code} (${destination.time_zone}).` : 'Local date at the arrival airport.'}
            required
          />
        )}
        <TextField
          id="flight-search-passengers"
          name="passengers"
          type="number"
          inputMode="numeric"
          min={1}
          label="Passengers (seats)"
          value={form.passengers}
          onChange={(event) => update('passengers', event.target.value)}
          error={errors.passengers}
          hint="Every passenger needs a seat. Separate adult, child and infant fares are not offered by the search service yet."
          required
        />
      </div>

      {/* Refinements stay active across new searches (FLT-15); they are edited in the results panel. */}
      {REFINEMENT_FIELDS.map((field) => (values[field] ? <input key={field} type="hidden" name={field} value={values[field]} /> : null))}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit">Search flights</Button>
        {Object.entries(errors).some(([field, message]) => message && (CRITERIA_FIELDS as readonly string[]).includes(field)) && (
          <p className="text-sm text-red-700 dark:text-red-300" role="status">Fix the highlighted fields to search.</p>
        )}
      </div>
    </form>
  );
}
