'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../../components/auth/auth-provider';
import { Container } from '../../../components/layout/container';
import { PageHeader } from '../../../components/layout/page-header';
import { Button } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
import { FeedbackMessage } from '../../../components/ui/feedback-message';
import { Spinner } from '../../../components/ui/spinner';
import { TextField } from '../../../components/ui/text-field';
import { getAirlineBaggagePolicy, getCancellationPolicy, saveAirlineBaggagePolicy, saveCancellationPolicy } from '../../../lib/api/flight-management';
import { apiFieldErrors } from '../../../lib/flights/api-errors';
import { describeCancellationTiers, formatMinorUnits } from '../../../lib/utils/flight-format';
import type { AirlineBaggagePolicy, CancellationPolicy } from '../../../types/flights';
import { RequestFailure } from './request-failure';
import { SectionFeedback, type SectionNotice } from './section-feedback';

type TierRow = { key: number; daysBeforeDeparture: string; refundPercentage: string };
let nextKey = 0;
const row = (days = '', percent = ''): TierRow => ({ key: nextKey++, daysBeforeDeparture: days, refundPercentage: percent });

/**
 * Airline-wide policies of the moderator's assigned airline: FLT-09 cancellation tiers and the FLT-08 default
 * extra-baggage policy. The airline id is the session's assignment; the backend rejects any other airline.
 */
export function AirlinePolicies() {
  const airlineId = useAuth().user?.assignedProviderId;
  const [data, setData] = useState<{ cancellation: CancellationPolicy; baggage: AirlineBaggagePolicy } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!airlineId) return;
    let cancelled = false;
    Promise.all([getCancellationPolicy(airlineId), getAirlineBaggagePolicy(airlineId)])
      .then(([cancellation, baggage]) => {
        if (!cancelled) setData({ cancellation, baggage });
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(failure);
      });
    return () => {
      cancelled = true;
    };
  }, [airlineId, revision]);

  return (
    <Container className="max-w-3xl space-y-6 py-8">
      <nav aria-label="Breadcrumb"><Link href="/flights/manage" className="text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">← Your flights</Link></nav>
      <PageHeader title="Airline policies" description="These apply to every flight of your airline. Existing bookings keep the policy they accepted." />
      {!airlineId ? (
        <FeedbackMessage tone="error" title="No airline is assigned to this account">An administrator has to assign an airline before its policies can be managed.</FeedbackMessage>
      ) : error ? (
        <RequestFailure error={error} onRetry={() => { setError(null); reload(); }} notFoundTitle="Airline not found" />
      ) : !data ? (
        <div className="flex justify-center py-12"><Spinner label="Loading policies…" /></div>
      ) : (
        <>
          <CancellationTiers key={`c-${data.cancellation.version}`} airlineId={airlineId} policy={data.cancellation} onSaved={reload} />
          <BaggageDefault key={`b-${data.baggage.extraBagPrice}-${data.baggage.maxExtraBagsPerPassenger}`} airlineId={airlineId} policy={data.baggage} onSaved={reload} />
        </>
      )}
    </Container>
  );
}

function CancellationTiers({ airlineId, policy, onSaved }: { airlineId: string; policy: CancellationPolicy; onSaved: () => void }) {
  const [rows, setRows] = useState<TierRow[]>(() =>
    policy.tiers.length > 0 ? [...policy.tiers].sort((a, b) => b.daysBeforeDeparture - a.daysBeforeDeparture).map((tier) => row(String(tier.daysBeforeDeparture), String(tier.refundPercentage))) : [row()],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<SectionNotice>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    const filled = rows.filter((entry) => entry.daysBeforeDeparture !== '' || entry.refundPercentage !== '');
    const found: Record<string, string> = {};
    const seen = new Set<string>();
    filled.forEach((entry, index) => {
      if (!/^\d+$/.test(entry.daysBeforeDeparture)) found[`tiers.${index}.daysBeforeDeparture`] = 'Days must be a whole number of 0 or more.';
      else if (seen.has(entry.daysBeforeDeparture)) found[`tiers.${index}.daysBeforeDeparture`] = 'Each tier needs a different number of days.';
      seen.add(entry.daysBeforeDeparture);
      const percent = Number(entry.refundPercentage);
      if (entry.refundPercentage === '' || Number.isNaN(percent) || percent < 0 || percent > 100) found[`tiers.${index}.refundPercentage`] = 'Refund must be a percentage from 0 to 100.';
    });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      const saved = await saveCancellationPolicy(airlineId, filled.map((entry) => ({ daysBeforeDeparture: Number(entry.daysBeforeDeparture), refundPercentage: Number(entry.refundPercentage) })));
      setNotice({ tone: 'success', title: 'Cancellation policy saved', body: `Version ${saved.version} applies to new bookings.` });
      onSaved();
    } catch (error) {
      const fieldErrors = apiFieldErrors(error);
      setErrors(fieldErrors);
      if (Object.keys(fieldErrors).length === 0) setNotice({ tone: 'error', error });
    } finally {
      setSaving(false);
    }
  }

  const preview = describeCancellationTiers(policy.tiers);
  return (
    <Card title="Cancellation policy (FLT-09)" subtitle="Days are calendar days before departure at the departure airport. Below the lowest tier the refund is 0%.">
      <p className="mb-3 text-sm text-zinc-700 dark:text-zinc-300">
        {policy.configured ? `Current policy (version ${policy.version}):` : 'No policy is saved yet, so cancellations are not refunded.'}
      </p>
      {preview.length > 0 && <ul className="mb-4 list-disc space-y-1 pl-5 text-sm text-zinc-700 dark:text-zinc-300">{preview.map((line) => <li key={line}>{line}</li>)}</ul>}
      <form onSubmit={submit} noValidate aria-label="Edit cancellation tiers" className="space-y-4">
        <fieldset disabled={saving} className="space-y-3">
          <legend className="text-sm font-medium text-zinc-800 dark:text-zinc-200">Tiers</legend>
          {rows.map((entry, index) => (
            <div key={entry.key} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
              <TextField id={`tier-${entry.key}-days`} label={`Tier ${index + 1}: days before departure`} type="number" min={0} inputMode="numeric" value={entry.daysBeforeDeparture} onChange={(event) => setRows(rows.map((item) => (item.key === entry.key ? { ...item, daysBeforeDeparture: event.target.value } : item)))} error={errors[`tiers.${index}.daysBeforeDeparture`]} />
              <TextField id={`tier-${entry.key}-percent`} label={`Tier ${index + 1}: refund %`} type="number" min={0} max={100} step="0.5" inputMode="decimal" value={entry.refundPercentage} onChange={(event) => setRows(rows.map((item) => (item.key === entry.key ? { ...item, refundPercentage: event.target.value } : item)))} error={errors[`tiers.${index}.refundPercentage`]} />
              <Button type="button" variant="outline" size="sm" className="sm:mt-6" onClick={() => setRows(rows.filter((item) => item.key !== entry.key))} aria-label={`Remove tier ${index + 1}`}>Remove</Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => setRows([...rows, row()])}>Add tier</Button>
        </fieldset>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">Saving replaces the whole policy. Saving with no tiers means no cancellation is refunded.</p>
        <Button type="submit" isLoading={saving}>Save cancellation policy</Button>
        <SectionFeedback notice={notice} onRefresh={onSaved} />
      </form>
    </Card>
  );
}

function BaggageDefault({ airlineId, policy, onSaved }: { airlineId: string; policy: AirlineBaggagePolicy; onSaved: () => void }) {
  const [form, setForm] = useState({ extraBagPrice: policy.extraBagPrice !== null ? String(policy.extraBagPrice) : '', maxExtraBagsPerPassenger: policy.maxExtraBagsPerPassenger !== null ? String(policy.maxExtraBagsPerPassenger) : '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<SectionNotice>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    const found: Record<string, string> = {};
    if (!/^\d+$/.test(form.extraBagPrice) || Number(form.extraBagPrice) < 1) found.extraBagPrice = 'The price per extra bag must be a whole number of at least 1 (minor units).';
    if (!/^\d+$/.test(form.maxExtraBagsPerPassenger)) found.maxExtraBagsPerPassenger = 'The maximum must be a whole number of 0 or more.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      await saveAirlineBaggagePolicy(airlineId, { extraBagPrice: Number(form.extraBagPrice), maxExtraBagsPerPassenger: Number(form.maxExtraBagsPerPassenger) });
      setNotice({ tone: 'success', title: 'Extra-baggage default saved', body: 'It applies to every cabin without its own override, for new bookings.' });
      onSaved();
    } catch (error) {
      const fieldErrors = apiFieldErrors(error);
      setErrors(fieldErrors);
      if (Object.keys(fieldErrors).length === 0) setNotice({ tone: 'error', error });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title="Extra baggage default (FLT-08)" subtitle="Cabins can override this on the flight screen.">
      <p className="mb-3 text-sm text-zinc-700 dark:text-zinc-300">
        {policy.configured && policy.extraBagPrice !== null && policy.currency
          ? `Current default: ${formatMinorUnits(policy.extraBagPrice, policy.currency)} per extra bag, up to ${policy.maxExtraBagsPerPassenger} per passenger.`
          : 'No default is saved yet, so extra bags cannot be added unless a cabin has its own override.'}
      </p>
      <form onSubmit={submit} noValidate aria-label="Edit extra baggage default" className="space-y-4">
        <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
          <TextField id="baggage-default-price" label="Price per extra bag" type="number" min={1} inputMode="numeric" value={form.extraBagPrice} onChange={(event) => setForm({ ...form, extraBagPrice: event.target.value })} error={errors.extraBagPrice} hint="Minor units of the platform currency, e.g. 15000 = 150.00." />
          <TextField id="baggage-default-max" label="Maximum extra bags per passenger" type="number" min={0} inputMode="numeric" value={form.maxExtraBagsPerPassenger} onChange={(event) => setForm({ ...form, maxExtraBagsPerPassenger: event.target.value })} error={errors.maxExtraBagsPerPassenger} hint="0 means no extra bags." />
        </fieldset>
        <Button type="submit" isLoading={saving}>Save extra-baggage default</Button>
        <SectionFeedback notice={notice} onRefresh={onSaved} />
      </form>
    </Card>
  );
}
