'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Spinner } from '../../components/ui/spinner';
import { TextField } from '../../components/ui/text-field';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { listAirports } from '../../lib/api/flights';
import { createItinerary } from '../../lib/api/itineraries';
import type { Airport } from '../../types/flights';
import { ItineraryAccess } from './itinerary-access';

export function ItineraryCreateView() {
  const router = useRouter();
  const [airports, setAirports] = useState<Airport[]>([]);
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('');
  const [countries, setCountries] = useState<string[]>([]);
  const [loadingCities, setLoadingCities] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    listAirports().then((items) => { if (active) setAirports(items); }).catch(() => { if (active) setError('Destination reference data is unavailable. Please retry later.'); }).finally(() => { if (active) setLoadingCities(false); });
    return () => { active = false; };
  }, []);

  const countryOptions = useMemo(() => [...new Map(airports.map((airport) => [airport.country.code, airport.country])).values()].sort((a, b) => a.name.localeCompare(b.name)), [airports]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    const nextErrors: Record<string, string> = {};
    if (!title.trim()) nextErrors.title = 'Enter an itinerary title.';
    if (!startDate) nextErrors.startDate = 'Choose a start date.';
    if (!countries.length) nextErrors.countries = 'Choose at least one destination country.';
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setSaving(true);
    try {
      const itinerary = await createItinerary({ title: title.trim(), countries, startDate });
      router.push(`/itineraries/${encodeURIComponent(itinerary._id)}`);
    } catch (cause) {
      const err = cause as { statusCode?: number; message?: string | string[]; errors?: Array<{field: string; messages: string[]}> };
      setFieldErrors(Object.fromEntries((err.errors ?? []).map((issue) => [issue.field, issue.messages.join(' ')])));
      setError(Array.isArray(err.message) ? err.message.join(' ') : err.message || 'The itinerary could not be created. Your details are still here; please retry.');
    } finally { setSaving(false); }
  }

  return <ItineraryAccess><main className="py-10"><Container><PageHeader title="Create an itinerary" description="Start with a title, destinations, and date. You can add city-by-city days next." />
    <Card className="mx-auto max-w-2xl"><form className="space-y-5" onSubmit={submit} noValidate>
      {error && <FeedbackMessage tone="error" title="Could not create itinerary">{error}</FeedbackMessage>}
      <TextField id="itinerary-title" label="Trip title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={100} required aria-invalid={Boolean(fieldErrors.title)} aria-describedby={fieldErrors.title ? 'title-error' : undefined} />{fieldErrors.title && <p id="title-error" className="text-sm text-red-700">{fieldErrors.title}</p>}
      <TextField id="itinerary-start-date" label="Start date" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} required aria-invalid={Boolean(fieldErrors.startDate)} aria-describedby={fieldErrors.startDate ? 'date-error' : undefined} />{fieldErrors.startDate && <p id="date-error" className="text-sm text-red-700">{fieldErrors.startDate}</p>}
      <fieldset aria-describedby={fieldErrors.countries ? 'countries-error' : 'country-hint'}>
        <legend className="mb-2 text-sm font-medium">Countries to visit</legend>
        <p id="country-hint" className="mb-3 text-sm text-zinc-600 dark:text-zinc-300">Choose from the countries in the current canonical destination catalog.</p>
        {loadingCities ? <div role="status" className="flex items-center gap-2"><Spinner size="sm" /> Loading destinations…</div> : <div className="grid gap-2 sm:grid-cols-2">{countryOptions.map((country) => <label key={country.code} className="flex min-h-11 items-center gap-3 rounded-lg border border-zinc-300 px-3 dark:border-zinc-700"><input type="checkbox" checked={countries.includes(country.code)} onChange={(event) => setCountries((current) => event.target.checked ? [...current, country.code] : current.filter((code) => code !== country.code))} />{country.name}</label>)}</div>}
        {fieldErrors.countries && <p id="countries-error" className="mt-2 text-sm text-red-700">{fieldErrors.countries}</p>}
      </fieldset>
      <div className="flex flex-wrap gap-3"><Button type="submit" isLoading={saving} disabled={loadingCities || !countryOptions.length}>{saving ? 'Creating…' : 'Create itinerary'}</Button><Link href="/itineraries" className="inline-flex min-h-10 items-center rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium dark:border-zinc-700">Cancel</Link></div>
    </form></Card>
  </Container></main></ItineraryAccess>;
}
