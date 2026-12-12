'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { TextField } from '../../components/ui/text-field';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { getReferenceCatalog } from '../../lib/api/reference-data';
import { apiFieldErrors } from '../../lib/api/field-errors';
import { createItinerary } from '../../lib/api/itineraries';
import type { ReferenceCatalog } from '../../types/reference-data';
import { CountryMultiPicker } from '../../components/ui/reference-pickers';
import { Skeleton } from '../../components/ui/skeleton';
import { ItineraryAccess } from './itinerary-access';

export function ItineraryCreateView() {
  const router = useRouter();
  const [catalog, setCatalog] = useState<ReferenceCatalog>();
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('');
  const [countries, setCountries] = useState<string[]>([]);
  const [loadingCities, setLoadingCities] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    getReferenceCatalog().then((items) => { if (active) { setCatalog(items); setCatalogError(''); } }).catch(() => { if (active) setCatalogError('Destination choices could not be loaded. Check your connection and retry.'); }).finally(() => { if (active) setLoadingCities(false); });
    return () => { active = false; };
  }, [catalogAttempt]);

  const countryOptions = catalog?.countries ?? [];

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
      const errors = apiFieldErrors(cause);
      setFieldErrors(errors);
      setError(Object.keys(errors).length ? '' : Array.isArray(err.message) ? err.message.join(' ') : err.message || 'The itinerary could not be created. Your details are still here; please retry.');
    } finally { setSaving(false); }
  }

  return <ItineraryAccess><div className="py-10"><Container><PageHeader title="Create an itinerary" description="Start with a title, destinations, and date. You can add city-by-city days next." />
    <Card className="mx-auto max-w-2xl"><form className="space-y-5" onSubmit={submit} noValidate>
      {error && <FeedbackMessage tone="error" title="Could not create itinerary">{error}</FeedbackMessage>}
      <TextField id="itinerary-title" label="Trip title" value={title} onChange={(event) => { setTitle(event.target.value); setFieldErrors((current) => ({ ...current, title: '' })); }} maxLength={100} required aria-invalid={Boolean(fieldErrors.title)} aria-describedby={fieldErrors.title ? 'title-error' : undefined} />{fieldErrors.title && <p id="title-error" role="alert" className="text-sm text-red-700">{fieldErrors.title}</p>}
      <TextField id="itinerary-start-date" label="Start date" type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); setFieldErrors((current) => ({ ...current, startDate: '' })); }} required aria-invalid={Boolean(fieldErrors.startDate)} aria-describedby={fieldErrors.startDate ? 'date-error' : undefined} />{fieldErrors.startDate && <p id="date-error" role="alert" className="text-sm text-red-700">{fieldErrors.startDate}</p>}
      {loadingCities ? <div role="status" aria-label="Loading destination choices"><Skeleton className="h-4 w-36" /><Skeleton className="mt-2 h-12 w-full" /></div> : catalog && <CountryMultiPicker catalog={catalog} values={countries} onChange={(values) => { setCountries(values); setFieldErrors((current) => ({ ...current, countries: '' })); }} error={fieldErrors.countries} />}
      {catalogError && <FeedbackMessage tone="error" title="Destinations unavailable" action={<Button type="button" variant="outline" onClick={() => { setLoadingCities(true); setCatalogAttempt((value) => value + 1); }}>Retry destinations</Button>}>{catalogError}</FeedbackMessage>}
      <div className="flex flex-wrap-reverse items-center justify-end gap-3"><Link href="/itineraries" className="inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium dark:border-zinc-700">Cancel</Link><Button type="submit" isLoading={saving} disabled={loadingCities || !countryOptions.length}>{saving ? 'Creating…' : 'Create itinerary'}</Button></div>
    </form></Card>
  </Container></div></ItineraryAccess>;
}
