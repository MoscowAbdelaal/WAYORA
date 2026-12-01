'use client';

import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '../../dashboard/shared';
import { Button } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
import { TextField } from '../../../components/ui/text-field';
import { addCabins, clearCabinBaggageOverride, setCabinBaggageOverride, updateCabin } from '../../../lib/api/flight-management';
import { apiFieldErrors } from '../../../lib/flights/api-errors';
import { formatMinorUnits } from '../../../lib/utils/flight-format';
import { CABIN_TYPES, type CabinType, type ManagedCabin, type ManagedFlight } from '../../../types/flights';
import { SectionFeedback, type SectionNotice } from './section-feedback';

const WHOLE = /^\d+$/;
const NUMBER = /^\d+(\.\d+)?$/;

function wholeError(value: string, label: string, min: number): string | undefined {
  if (!value) return `Enter the ${label}.`;
  if (!WHOLE.test(value) || Number(value) < min) return `The ${label} must be a whole number of at least ${min}.`;
  return undefined;
}

/**
 * Cabins of one flight: FLT-05 price and seat-count edits, FLT-04 new cabin categories and FLT-08 per-cabin
 * extra-baggage overrides. Seat floors (booked + held) and the rules in force come from GET /api/flights/mine/:id;
 * the backend enforces every rule.
 */
export function CabinEditor({ flight, editable, onSaved }: { flight: ManagedFlight; editable: boolean; onSaved: () => void }) {
  const missing = CABIN_TYPES.filter((type) => !flight.cabins.some((cabin) => cabin.type === type));
  return (
    <Card title="Cabins" subtitle="Prices are per seat, in minor units of the platform currency (e.g. 45050 = 450.50).">
      <div className="space-y-6">
        {flight.cabins.length === 0 && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">This flight has no cabins yet, so travelers cannot find or book it. Add at least one cabin.</p>
        )}
        {flight.cabins.map((cabin) => (
          <CabinRow key={cabin.id} flightId={flight.id} cabin={cabin} editable={editable} onSaved={onSaved} />
        ))}
        {editable && missing.length > 0 && <AddCabin flightId={flight.id} types={missing} onSaved={onSaved} />}
      </div>
    </Card>
  );
}

function CabinRow({ flightId, cabin, editable, onSaved }: { flightId: string; cabin: ManagedCabin; editable: boolean; onSaved: () => void }) {
  const [form, setForm] = useState({ price: String(cabin.price), totalSeats: String(cabin.totalSeats) });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<SectionNotice>(null);
  const [saving, setSaving] = useState(false);
  const floor = cabin.bookedSeats + cabin.heldSeats;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    const found: Record<string, string> = {};
    const priceError = wholeError(form.price, 'price', 1);
    const seatsError = wholeError(form.totalSeats, 'seat count', 1);
    if (priceError) found.price = priceError;
    if (seatsError) found.totalSeats = seatsError;
    const changes: { price?: number; totalSeats?: number } = {};
    if (!priceError && Number(form.price) !== cabin.price) changes.price = Number(form.price);
    if (!seatsError && Number(form.totalSeats) !== cabin.totalSeats) changes.totalSeats = Number(form.totalSeats);
    if (Object.keys(found).length === 0 && Object.keys(changes).length === 0) found.price = 'Change the price or the seat count before saving.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      await updateCabin(flightId, cabin.id, changes);
      setNotice({ tone: 'success', title: `${cabin.type} saved`, body: changes.price !== undefined ? 'The new price applies to new bookings only.' : 'The seat count was updated.' });
      onSaved();
    } catch (error) {
      const fieldErrors = apiFieldErrors(error);
      setErrors(fieldErrors);
      if (Object.keys(fieldErrors).length === 0) setNotice({ tone: 'error', error });
    } finally {
      setSaving(false);
    }
  }

  const id = `cabin-${cabin.id}`;
  return (
    <section aria-label={`${cabin.type} cabin`} className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-semibold text-zinc-900 dark:text-zinc-50">{cabin.type}</h4>
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          {cabin.bookedSeats} booked · {cabin.heldSeats} held · {cabin.seatsRemaining} free · {cabin.freeBaggageAllowance} free {cabin.freeBaggageAllowance === 1 ? 'bag' : 'bags'} up to {cabin.maxBaggageWeightKg} kg
        </p>
      </div>
      <form onSubmit={submit} noValidate aria-label={`Edit ${cabin.type} price and seats`} className="space-y-3">
        <fieldset disabled={!editable || saving} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
          <TextField id={`${id}-price`} label="Price per seat" type="number" min={1} inputMode="numeric" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} error={errors.price} hint={WHOLE.test(form.price) ? `= ${formatMinorUnits(Number(form.price), cabin.currency)}. Existing bookings keep their price.` : 'Minor units.'} />
          <TextField id={`${id}-totalSeats`} label="Total seats" type="number" min={1} inputMode="numeric" value={form.totalSeats} onChange={(event) => setForm({ ...form, totalSeats: event.target.value })} error={errors.totalSeats} hint={`Cannot go below ${floor} (booked + held).`} />
          <Button type="submit" variant="outline" isLoading={saving} className="sm:mt-6">Save {cabin.type}</Button>
        </fieldset>
        <SectionFeedback notice={notice} onRefresh={onSaved} />
      </form>
      <BaggageOverride flightId={flightId} cabin={cabin} editable={editable} onSaved={onSaved} />
    </section>
  );
}

function BaggageOverride({ flightId, cabin, editable, onSaved }: { flightId: string; cabin: ManagedCabin; editable: boolean; onSaved: () => void }) {
  const rules = cabin.extraBaggage;
  const [form, setForm] = useState({
    extraBagPrice: rules.source === 'cabin' && rules.extraBagPrice !== null ? String(rules.extraBagPrice) : '',
    maxExtraBagsPerPassenger: rules.source === 'cabin' ? String(rules.maxExtraBagsPerPassenger) : '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<SectionNotice>(null);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const id = `baggage-${cabin.id}`;

  const inForce =
    rules.source === 'none'
      ? 'No extra bags can be added: neither this cabin nor the airline has an extra-baggage policy.'
      : `${rules.source === 'cabin' ? 'This cabin\'s override' : 'Airline default'}: ${rules.extraBagPrice !== null && rules.currency ? formatMinorUnits(rules.extraBagPrice, rules.currency) : '—'} per extra bag, up to ${rules.maxExtraBagsPerPassenger} per passenger.`;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    const found: Record<string, string> = {};
    const priceError = wholeError(form.extraBagPrice, 'extra bag price', 1);
    const maxError = wholeError(form.maxExtraBagsPerPassenger, 'maximum extra bags', 0);
    if (priceError) found.extraBagPrice = priceError;
    if (maxError) found.maxExtraBagsPerPassenger = maxError;
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      await setCabinBaggageOverride(flightId, cabin.id, { extraBagPrice: Number(form.extraBagPrice), maxExtraBagsPerPassenger: Number(form.maxExtraBagsPerPassenger) });
      setNotice({ tone: 'success', title: 'Extra-baggage override saved', body: `${cabin.type} now uses its own extra-baggage rules.` });
      onSaved();
    } catch (error) {
      const fieldErrors = apiFieldErrors(error);
      setErrors(fieldErrors);
      if (Object.keys(fieldErrors).length === 0) setNotice({ tone: 'error', error });
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setSaving(true);
    try {
      await clearCabinBaggageOverride(flightId, cabin.id);
      setConfirming(false);
      setForm({ extraBagPrice: '', maxExtraBagsPerPassenger: '' });
      setNotice({ tone: 'success', title: 'Override removed', body: 'The airline default applies to this cabin again.' });
      onSaved();
    } catch (error) {
      setConfirming(false);
      setNotice({ tone: 'error', error });
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="rounded-lg bg-zinc-50 p-3 dark:bg-zinc-950">
      <summary className="cursor-pointer text-sm font-medium text-zinc-800 dark:text-zinc-200">Extra baggage (FLT-08)</summary>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">{inForce}</p>
      <form onSubmit={save} noValidate aria-label={`${cabin.type} extra-baggage override`} className="mt-3 space-y-3">
        <fieldset disabled={!editable || saving} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
          <TextField id={`${id}-price`} label="Price per extra bag" type="number" min={1} inputMode="numeric" value={form.extraBagPrice} onChange={(event) => setForm({ ...form, extraBagPrice: event.target.value })} error={errors.extraBagPrice} hint={WHOLE.test(form.extraBagPrice) ? `= ${formatMinorUnits(Number(form.extraBagPrice), cabin.currency)}` : 'Minor units.'} />
          <TextField id={`${id}-max`} label="Maximum extra bags per passenger" type="number" min={0} inputMode="numeric" value={form.maxExtraBagsPerPassenger} onChange={(event) => setForm({ ...form, maxExtraBagsPerPassenger: event.target.value })} error={errors.maxExtraBagsPerPassenger} hint="0 means no extra bags." />
          <div className="flex flex-wrap gap-2 sm:mt-6">
            <Button type="submit" size="sm" variant="outline" isLoading={saving}>Save override</Button>
            {rules.source === 'cabin' && <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(true)}>Remove override</Button>}
          </div>
        </fieldset>
        <SectionFeedback notice={notice} onRefresh={onSaved} />
      </form>
      {confirming && (
        <ConfirmDialog
          title={`Remove the ${cabin.type} extra-baggage override?`}
          description="The airline's default extra-baggage policy will apply to this cabin for new bookings. Existing bookings are not changed."
          busy={saving}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void remove()}
        />
      )}
    </details>
  );
}

function AddCabin({ flightId, types, onSaved }: { flightId: string; types: CabinType[]; onSaved: () => void }) {
  const empty = { type: types[0], totalSeats: '', price: '', freeBaggageAllowance: '', maxBaggageWeightKg: '' };
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<SectionNotice>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    const found: Record<string, string> = {};
    const seats = wholeError(form.totalSeats, 'seat count', 1);
    const price = wholeError(form.price, 'price', 1);
    const bags = wholeError(form.freeBaggageAllowance, 'free bag allowance', 0);
    if (seats) found.totalSeats = seats;
    if (price) found.price = price;
    if (bags) found.freeBaggageAllowance = bags;
    if (!form.maxBaggageWeightKg) found.maxBaggageWeightKg = 'Enter the maximum weight per bag.';
    else if (!NUMBER.test(form.maxBaggageWeightKg) || Number(form.maxBaggageWeightKg) <= 0) found.maxBaggageWeightKg = 'The maximum weight per bag must be a number of kilograms above 0.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      await addCabins(flightId, [{
        type: form.type,
        totalSeats: Number(form.totalSeats),
        price: Number(form.price),
        freeBaggageAllowance: Number(form.freeBaggageAllowance),
        maxBaggageWeightKg: Number(form.maxBaggageWeightKg),
      }]);
      setNotice({ tone: 'success', title: `${form.type} added`, body: 'Travelers can now find this cabin in search.' });
      setForm(empty);
      onSaved();
    } catch (error) {
      // Nested backend fields arrive as cabins.0.<field>.
      const fieldErrors = Object.fromEntries(Object.entries(apiFieldErrors(error)).map(([field, message]) => [field.replace(/^cabins\.\d+\./, ''), message]));
      setErrors(fieldErrors);
      if (Object.keys(fieldErrors).length === 0) setNotice({ tone: 'error', error });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Add a cabin" className="space-y-4 rounded-lg border border-dashed border-zinc-300 p-4 dark:border-zinc-700">
      <h4 className="font-semibold text-zinc-900 dark:text-zinc-50">Add a cabin (FLT-04)</h4>
      <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <label htmlFor="add-cabin-type" className="flex flex-col gap-1.5 text-sm font-medium text-zinc-800 dark:text-zinc-200">
          Category
          <select id="add-cabin-type" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as CabinType })} className="min-h-10 rounded-lg border border-zinc-300 bg-surface px-3 py-2 font-normal text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100">
            {types.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
        </label>
        <TextField id="add-cabin-totalSeats" label="Seats" type="number" min={1} inputMode="numeric" value={form.totalSeats} onChange={(event) => setForm({ ...form, totalSeats: event.target.value })} error={errors.totalSeats} />
        <TextField id="add-cabin-price" label="Price per seat" type="number" min={1} inputMode="numeric" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} error={errors.price} hint="Minor units." />
        <TextField id="add-cabin-freeBaggageAllowance" label="Free bags" type="number" min={0} inputMode="numeric" value={form.freeBaggageAllowance} onChange={(event) => setForm({ ...form, freeBaggageAllowance: event.target.value })} error={errors.freeBaggageAllowance} />
        <TextField id="add-cabin-maxBaggageWeightKg" label="Max kg per bag" type="number" min={1} inputMode="decimal" value={form.maxBaggageWeightKg} onChange={(event) => setForm({ ...form, maxBaggageWeightKg: event.target.value })} error={errors.maxBaggageWeightKg} />
      </fieldset>
      <Button type="submit" size="sm" isLoading={saving}>Add cabin</Button>
      <SectionFeedback notice={notice} onRefresh={onSaved} />
    </form>
  );
}
