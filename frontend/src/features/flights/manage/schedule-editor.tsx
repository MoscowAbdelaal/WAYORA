'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
import { TextField } from '../../../components/ui/text-field';
import { updateFlightSchedule } from '../../../lib/api/flight-management';
import { apiFieldErrors } from '../../../lib/flights/api-errors';
import type { ManagedFlight } from '../../../types/flights';
import { SectionFeedback, type SectionNotice } from './section-feedback';

/** `2030-12-05T12:00:00+02:00` -> `2030-12-05T12:00`, the airport-local value the API accepts back. */
function localInput(local: string | null): string {
  return local ? local.slice(0, 16) : '';
}

/**
 * FLT-05 schedule edit: departure and arrival times only, in each airport's local time. Airports are never
 * editable through the API, so they are shown read-only. Only changed times are sent.
 */
export function ScheduleEditor({ flight, editable, onSaved }: { flight: ManagedFlight; editable: boolean; onSaved: () => void }) {
  const original = { departureTime: localInput(flight.schedule.departure.local), arrivalTime: localInput(flight.schedule.arrival.local) };
  const [form, setForm] = useState(original);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<SectionNotice>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    const changes: { departureTime?: string; arrivalTime?: string } = {};
    if (form.departureTime !== original.departureTime) changes.departureTime = form.departureTime;
    if (form.arrivalTime !== original.arrivalTime) changes.arrivalTime = form.arrivalTime;
    const found: Record<string, string> = {};
    if (!form.departureTime) found.departureTime = 'Enter the local departure date and time.';
    if (!form.arrivalTime) found.arrivalTime = 'Enter the local arrival date and time.';
    if (Object.keys(found).length === 0 && Object.keys(changes).length === 0) found.departureTime = 'Change the departure or arrival time before saving.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      const result = await updateFlightSchedule(flight.id, changes);
      const { sent, failed, skippedReason } = result.notifications;
      setNotice({
        tone: 'success',
        title: 'Schedule saved',
        body: skippedReason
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
  return (
    <Card title="Schedule" subtitle="Times are local to each airport and stored in UTC by the server.">
      <form onSubmit={submit} noValidate aria-label="Edit schedule" className="space-y-4">
        <fieldset disabled={!editable || zonesMissing || saving} className="space-y-4">
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div><dt className="font-medium text-zinc-800 dark:text-zinc-200">Departure airport</dt><dd>{flight.departureAirport}</dd></div>
            <div><dt className="font-medium text-zinc-800 dark:text-zinc-200">Arrival airport</dt><dd>{flight.arrivalAirport}</dd></div>
          </dl>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Airports cannot be changed after a flight is created.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField id="edit-departureTime" type="datetime-local" label={`Departure (local time at ${flight.departureAirport})`} value={form.departureTime} onChange={(event) => setForm({ ...form, departureTime: event.target.value })} error={errors.departureTime} hint={flight.schedule.departure.timeZone ? `Time zone: ${flight.schedule.departure.timeZone}` : undefined} />
            <TextField id="edit-arrivalTime" type="datetime-local" label={`Arrival (local time at ${flight.arrivalAirport})`} value={form.arrivalTime} onChange={(event) => setForm({ ...form, arrivalTime: event.target.value })} error={errors.arrivalTime} hint={flight.schedule.arrival.timeZone ? `Time zone: ${flight.schedule.arrival.timeZone}` : undefined} />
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
