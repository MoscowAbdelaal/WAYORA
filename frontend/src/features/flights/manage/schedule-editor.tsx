'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
import { TextField } from '../../../components/ui/text-field';
import { updateFlightSchedule } from '../../../lib/api/flight-management';
import { listAirports } from '../../../lib/api/flights';
import { apiFieldErrors } from '../../../lib/flights/api-errors';
import type { Airport, ManagedFlight } from '../../../types/flights';
import { SectionFeedback, type SectionNotice } from './section-feedback';
import { AirportPicker } from '../airport-picker';

/** `2030-12-05T12:00:00+02:00` -> `2030-12-05T12:00`, the airport-local value the API accepts back. */
function localInput(local: string | null): string {
  return local ? local.slice(0, 16) : '';
}

/**
 * FLT-05 schedule edit: local times and, before any booking exists, airport changes.
 */
export function ScheduleEditor({ flight, editable, onSaved }: { flight: ManagedFlight; editable: boolean; onSaved: () => void }) {
  const original = { departureTime: localInput(flight.schedule.departure.local), arrivalTime: localInput(flight.schedule.arrival.local), departureAirport: flight.departureAirport, arrivalAirport: flight.arrivalAirport };
  const [form, setForm] = useState(original);
  const [airports, setAirports] = useState<Airport[] | null>(null);
  const [airportsError, setAirportsError] = useState<unknown>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<SectionNotice>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listAirports().then((items) => { if (!cancelled) setAirports(items); }).catch((error: unknown) => { if (!cancelled) setAirportsError(error); });
    return () => { cancelled = true; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    const changes: { departureTime?: string; arrivalTime?: string; departureAirport?: string; arrivalAirport?: string } = {};
    const routeChanged = form.departureAirport !== original.departureAirport || form.arrivalAirport !== original.arrivalAirport;
    if (form.departureTime !== original.departureTime) changes.departureTime = form.departureTime;
    if (form.arrivalTime !== original.arrivalTime) changes.arrivalTime = form.arrivalTime;
    if (form.departureAirport !== original.departureAirport) changes.departureAirport = form.departureAirport;
    if (form.arrivalAirport !== original.arrivalAirport) changes.arrivalAirport = form.arrivalAirport;
    if (routeChanged) {
      changes.departureTime = form.departureTime;
      changes.arrivalTime = form.arrivalTime;
    }
    const found: Record<string, string> = {};
    if (!form.departureTime) found.departureTime = 'Enter the local departure date and time.';
    if (!form.arrivalTime) found.arrivalTime = 'Enter the local arrival date and time.';
    if (form.departureAirport === form.arrivalAirport) found.arrivalAirport = 'Choose a different arrival airport.';
    if (Object.keys(found).length === 0 && Object.keys(changes).length === 0) found.departureTime = 'Change the departure, arrival, or airport before saving.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      const result = await updateFlightSchedule(flight.id, changes);
      const { sent, failed, skippedReason } = result.notifications;
      setNotice({
        tone: 'success',
        title: routeChanged ? 'Route saved' : 'Schedule saved',
        body: routeChanged
          ? 'The airport route and local schedule were updated.'
          : skippedReason
          ? `Passengers were not notified: ${skippedReason}`
          : `${sent} ${sent === 1 ? 'passenger was' : 'passengers were'} notified${failed > 0 ? `; ${failed} notification${failed === 1 ? '' : 's'} could not be sent` : ''}.`,
      });
      onSaved();
    } catch (error) {
      const fieldErrors = apiFieldErrors(error);
      setErrors(fieldErrors);
      if (Object.keys(fieldErrors).length === 0) setNotice({ tone: 'error', error });
    } finally {
      setSaving(false);
    }
  }

  const zonesMissing = !flight.schedule.departure.local || !flight.schedule.arrival.local;
  const departureCityId = airports?.find((airport) => airport.iata_code === form.departureAirport)?.city_id;
  const departureZone = airports?.find((airport) => airport.iata_code === form.departureAirport)?.time_zone;
  const arrivalZone = airports?.find((airport) => airport.iata_code === form.arrivalAirport)?.time_zone;
  const routeChanged = form.departureAirport !== original.departureAirport || form.arrivalAirport !== original.arrivalAirport;
  return (
    <Card title="Schedule" subtitle="Times are local to each airport and stored in UTC by the server.">
      <form onSubmit={submit} noValidate aria-label="Edit schedule" className="space-y-4">
        <fieldset disabled={!editable || zonesMissing || saving} className="space-y-4">
          {airportsError !== null && <p role="status" className="text-sm text-red-700 dark:text-red-300">Airport options could not be loaded. Times can still be edited; refresh to try loading airports again.</p>}
          {airports && <div className="grid gap-4 sm:grid-cols-2">
            <AirportPicker id="edit-departureAirport" name="departureAirport" label="Departure airport" airports={airports} value={form.departureAirport} onChange={(departureAirport) => setForm({ ...form, departureAirport })} error={errors.departureAirport} />
            <AirportPicker id="edit-arrivalAirport" name="arrivalAirport" label="Arrival airport" airports={airports} value={form.arrivalAirport} onChange={(arrivalAirport) => setForm({ ...form, arrivalAirport })} error={errors.arrivalAirport} excludeCityId={departureCityId} />
          </div>}
          {!airports && !airportsError && <p role="status" className="text-sm text-zinc-500">Loading airport choices…</p>}
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Airports can be changed only before the first booking. Changing a route requires both local departure and arrival times.</p>
          {routeChanged && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">Review both displayed times: they will be interpreted in the selected airports’ time zones when you save the route.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField id="edit-departureTime" type="datetime-local" label={`Departure (local time at ${form.departureAirport})`} value={form.departureTime} onChange={(event) => setForm({ ...form, departureTime: event.target.value })} error={errors.departureTime} hint={departureZone ? `Time zone: ${departureZone}` : undefined} />
            <TextField id="edit-arrivalTime" type="datetime-local" label={`Arrival (local time at ${form.arrivalAirport})`} value={form.arrivalTime} onChange={(event) => setForm({ ...form, arrivalTime: event.target.value })} error={errors.arrivalTime} hint={arrivalZone ? `Time zone: ${arrivalZone}` : undefined} />
          </div>
          {editable && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200" id="schedule-impact">
              Saving a new time sends an in-app notification to every passenger with a Confirmed booking on this flight.
            </p>
          )}
          {zonesMissing && <p className="text-sm text-amber-700 dark:text-amber-300">Times cannot be edited while an airport has no valid time zone in the reference data.</p>}
          <Button type="submit" isLoading={saving} aria-describedby="schedule-impact">Save schedule</Button>
        </fieldset>
        <SectionFeedback notice={notice} onRefresh={onSaved} />
      </form>
    </Card>
  );
}
