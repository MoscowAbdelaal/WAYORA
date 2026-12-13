'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Spinner } from '../../components/ui/spinner';
import { Skeleton } from '../../components/ui/skeleton';
import { TextField } from '../../components/ui/text-field';
import { Combobox } from '../../components/ui/combobox';
import { confirmAction } from '../../components/ui/confirm-action';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { getReferenceCatalog } from '../../lib/api/reference-data';
import { apiFieldErrors, type ApiFieldErrors } from '../../lib/api/field-errors';
import { CityPicker, CountryMultiPicker, CurrencySelect } from '../../components/ui/reference-pickers';
import {
  addActivity, addBudgetEntry, addItineraryBookingLink, addItineraryDay, addTransportCost, deleteActivity, deleteBudgetEntry,
  deleteItinerary, deleteItineraryDay, deleteTransportCost, getBudgetSummary, getConvertedBudget,
  downloadItineraryPdf, getItinerary, listActivityImages, listItineraryBookingLinks, removeActivityImage,
  removeItineraryBookingLink, reorderItineraryActivity, reorderItineraryDay,
  updateActivity, updateBudgetEntry, updateItinerary, updateItineraryDay, updateTransportCost, uploadActivityImages,
  type ItineraryBookingLink,
} from '../../lib/api/itineraries';
import type { ActivityInput } from '../../lib/api/itineraries';
import type { ReferenceCatalog } from '../../types/reference-data';
import type { ConvertedItineraryBudget, Itinerary, ItineraryBudgetSummary } from '../../types/itineraries';
import { ItineraryAccess } from './itinerary-access';
import { ItineraryFlightSearchPanel } from './itinerary-flight-search-panel';
import { getCityAttractionSuggestions } from './itinerary-attractions';
import { ItineraryHotelSearchPanel } from './itinerary-hotel-search-panel';
import { ItineraryCityGroups } from './itinerary-city-groups';
import { listFlightBookings, type FlightBookingRecord } from '../../lib/api/flight-bookings';
import { listHotelReservations, type HotelReservation } from '../../lib/api/hotel-reservations';

const BUDGET_CATEGORIES = ['Food', 'Accommodation', 'In-city Transport', 'Activities'] as const;

function readableError(error: unknown, fallback: string) {
  const result = error as { message?: string | string[]; statusCode?: number };
  if (result?.statusCode === 409) return 'This itinerary changed while you were editing. Reload the latest version and retry your change.';
  if (Array.isArray(result?.message)) return result.message.join(' ');
  return result?.message || fallback;
}

function dateOnly(value: string) { return value.slice(0, 10); }

export function ItineraryEditorView({ id }: { id: string }) {
  const router = useRouter();
  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [catalog, setCatalog] = useState<ReferenceCatalog>();
  const [budget, setBudget] = useState<ItineraryBudgetSummary | null>(null);
  const [converted, setConverted] = useState<ConvertedItineraryBudget | null>(null);
  const [convertedError, setConvertedError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [dirty, setDirty] = useState(false);
  const [retry, setRetry] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('');
  const [countryCodes, setCountryCodes] = useState<string[]>([]);
  const [detailsErrors, setDetailsErrors] = useState<ApiFieldErrors>({});
  const [bookingLinks, setBookingLinks] = useState<ItineraryBookingLink[]>([]);
  const [flightBookings, setFlightBookings] = useState<FlightBookingRecord[]>([]);
  const [hotelReservations, setHotelReservations] = useState<HotelReservation[]>([]);
  const [bookingLinksError, setBookingLinksError] = useState('');
  const [bookingOptionsLoading, setBookingOptionsLoading] = useState(true);

  const cityOptions = catalog?.cities ?? [];
  const reload = useCallback(async () => {
    const latest = await getItinerary(id);
    setItinerary(latest);
    setTitle(latest.title);
    setStartDate(dateOnly(latest.startDate));
    setCountryCodes(latest.countries.map((country) => country.code));
    try { setBudget(await getBudgetSummary(id)); } catch { setBudget(null); }
    try { setBookingLinks((await listItineraryBookingLinks(id)).items); setBookingLinksError(''); }
    catch (cause) { setBookingLinksError(readableError(cause, 'Booking links could not be refreshed.')); }
    setConverted(null);
    setConvertedError('');
  }, [id]);

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading represents this route request.
    setLoading(true);
    Promise.all([getItinerary(id), getReferenceCatalog()]).then(async ([result, refs]) => {
      if (!active) return;
      setItinerary(result);
      setTitle(result.title);
      setStartDate(dateOnly(result.startDate));
      setCountryCodes(result.countries.map((country) => country.code));
      setCatalog(refs);
      try { const summary = await getBudgetSummary(id); if (active) setBudget(summary); } catch { if (active) setBudget(null); }
      try {
        const [links, flights, hotels] = await Promise.all([
          listItineraryBookingLinks(id), listFlightBookings(), listHotelReservations(),
        ]);
        if (active) {
          setBookingLinks(links.items);
          setFlightBookings([...flights.upcoming, ...flights.past, ...flights.cancelled]);
          setHotelReservations([...hotels.upcoming, ...hotels.past, ...hotels.cancelled]);
          setBookingLinksError('');
        }
      } catch (cause) {
        if (active) setBookingLinksError(readableError(cause, 'Your bookings could not be loaded. Try again.'));
      } finally { if (active) setBookingOptionsLoading(false); }
    }).catch((cause) => { if (active) setError(readableError(cause, 'This itinerary is unavailable or could not be loaded.')); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, retry]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function mutate(action: () => Promise<unknown>, message: string, onFieldErrors?: (errors: ApiFieldErrors) => void): Promise<boolean> {
    setSaving(true); setError(''); setSuccess('');
    try {
      await action();
      await reload();
      setDirty(false);
      setSuccess(message);
      return true;
    } catch (cause) {
      const fieldErrors = apiFieldErrors(cause);
      if (Object.keys(fieldErrors).length) onFieldErrors?.(fieldErrors);
      setError(readableError(cause, 'The change was not saved. Your current form values are still here; retry or reload.'));
    }
    finally { setSaving(false); }
    return false;
  }

  async function saveDetails(event: FormEvent) {
    event.preventDefault();
    const localErrors: ApiFieldErrors = {};
    if (!title.trim()) localErrors.title = 'Enter a trip title.';
    if (!startDate) localErrors.startDate = 'Choose a start date.';
    if (!countryCodes.length) localErrors.countries = 'Choose at least one country.';
    setDetailsErrors(localErrors);
    if (Object.keys(localErrors).length) return;
    await mutate(() => updateItinerary(id, { title: title.trim(), startDate, countries: countryCodes }), 'Trip details saved.', setDetailsErrors);
  }

  async function deleteThisItinerary() {
    if (!await confirmAction({ title: 'Delete this itinerary?', description: 'This permanently removes the itinerary, its days, and planning data.', confirmLabel: 'Delete itinerary' })) return;
    setSaving(true); setError('');
    try { await deleteItinerary(id); router.replace('/itineraries'); }
    catch (cause) { setError(readableError(cause, 'The itinerary could not be deleted.')); setSaving(false); }
  }

  async function setVisibility(visibility: 'Private' | 'Public') {
    await mutate(() => updateItinerary(id, { visibility }), `Itinerary is now ${visibility.toLowerCase()}.`);
  }

  async function convertBudget() {
    setConvertedError(''); setConverted(null);
    try { setConverted(await getConvertedBudget(id)); }
    catch (cause) { setConvertedError(readableError(cause, 'Currency conversion is currently unavailable. Your saved amounts have not changed.')); }
  }

  async function exportPdf() {
    setExporting(true); setError('');
    try {
      const file = await downloadItineraryPdf(id);
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${itinerary?.title.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || 'itinerary'}.pdf`;
      document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    } catch (cause) { setError(readableError(cause, 'PDF export is unavailable.')); }
    finally { setExporting(false); }
  }

  if (loading) return <ItineraryAccess><Container className="space-y-6 py-8" role="status" aria-label="Loading itinerary"><span className="sr-only">Loading itinerary…</span><div><Skeleton className="h-9 w-72" /><Skeleton className="mt-3 h-4 w-80 max-w-full" /></div><div className="grid gap-6 lg:grid-cols-[2fr_1fr]"><div className="space-y-5"><Card><Skeleton className="h-6 w-48" /><Skeleton className="mt-4 h-4 w-40" /><Skeleton className="mt-6 h-36 w-full" /></Card><Card><Skeleton className="h-6 w-40" /><Skeleton className="mt-4 h-24 w-full" /></Card></div><Card><Skeleton className="h-6 w-40" /><Skeleton className="mt-5 h-4 w-full" /><Skeleton className="mt-3 h-4 w-2/3" /><Skeleton className="mt-6 h-11 w-36" /></Card></div></Container></ItineraryAccess>;
  if (!itinerary) return <ItineraryAccess><div className="py-10"><Container><FeedbackMessage tone="error" title="Unable to open itinerary" action={<Button variant="outline" onClick={() => { setLoading(true); setError(''); setRetry((value) => value + 1); }}>Retry</Button>}>{error || 'Itinerary not found.'}</FeedbackMessage><Link className="mt-5 inline-flex min-h-11 items-center underline" href="/itineraries">Back to my itineraries</Link></Container></div></ItineraryAccess>;

  return <ItineraryAccess><div className="py-10"><Container>
    <PageHeader title={itinerary.title} description={`${itinerary.countries.map((country) => country.name).join(', ')} · starts ${new Date(itinerary.startDate).toLocaleDateString()} · ${itinerary.numberOfDays} ${itinerary.numberOfDays === 1 ? 'day' : 'days'}`} actions={<><Link href="/itineraries" onClick={(event) => { if (dirty) { event.preventDefault(); void confirmAction({ title: 'Leave without saving?', description: 'Your unsaved trip detail changes will be discarded.', confirmLabel: 'Discard changes' }).then((confirmed) => { if (confirmed) router.push('/itineraries'); }); } }} className="inline-flex min-h-10 items-center rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium dark:border-zinc-700">My itineraries</Link>{itinerary.visibility === 'Public' && <Link href={`/itineraries/explore/${encodeURIComponent(id)}`} onClick={(event) => { if (dirty) { event.preventDefault(); void confirmAction({ title: 'Leave without saving?', description: 'Your unsaved trip detail changes will be discarded.', confirmLabel: 'Discard changes' }).then((confirmed) => { if (confirmed) router.push(`/itineraries/explore/${encodeURIComponent(id)}`); }); } }} className="inline-flex min-h-10 items-center rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium dark:border-zinc-700">Public preview</Link>}</>} />
    <div className="mb-6 space-y-3" aria-live="polite">{error && <FeedbackMessage tone="error" title="Change not completed" action={<Button size="sm" variant="outline" onClick={() => { setLoading(true); setRetry((value) => value + 1); }}>Reload itinerary</Button>}>{error}</FeedbackMessage>}{success && <FeedbackMessage tone="success" title="Saved">{success}</FeedbackMessage>}</div>
    {dirty && <p className="mb-4 text-sm font-medium text-amber-800 dark:text-amber-300">You have unsaved changes. Save before leaving this page.</p>}
    <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(17rem,1fr)]">
      <section aria-label="Itinerary days" className="space-y-5">
        {itinerary.days.map((day, index) => <DayCard key={day._id} itineraryId={id} day={day} index={index} dayCount={itinerary.days.length} catalog={catalog} saving={saving || dirty} onDirty={() => setDirty(true)} mutate={mutate} onError={setError} bookingLinks={bookingLinks} flightBookings={flightBookings} hotelReservations={hotelReservations} bookingOptionsLoading={bookingOptionsLoading} bookingLinksError={bookingLinksError} onRetryBookingLinks={() => { setBookingOptionsLoading(true); setBookingLinksError(''); setRetry((value) => value + 1); }} />)}
        <AddDayForm catalog={catalog} disabled={saving || dirty || itinerary.days.length >= 60} onSubmit={(input, onFieldErrors) => mutate(() => addItineraryDay(id, input), 'Day added.', onFieldErrors)} />
      </section>
      <aside className="space-y-5">
        <ItineraryCityGroups groups={itinerary.cityGroups} />
        <Card title="Trip details" subtitle="Title and start date determine the itinerary dates.">
          <form className="space-y-4" noValidate onSubmit={saveDetails}>
            <TextField id="trip-title" label="Title" value={title} maxLength={100} onChange={(event) => { setTitle(event.target.value); setDetailsErrors((current) => ({ ...current, title: '' })); setDirty(true); }} required error={detailsErrors.title} />
            <TextField id="trip-start-date" label="Start date" type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); setDetailsErrors((current) => ({ ...current, startDate: '' })); setDirty(true); }} required error={detailsErrors.startDate} />
            {catalog && <CountryMultiPicker catalog={catalog} values={countryCodes} onChange={(values) => { setCountryCodes(values); setDetailsErrors((current) => ({ ...current, countries: '' })); setDirty(true); }} error={detailsErrors.countries || (!countryCodes.length ? 'Choose at least one country.' : undefined)} />}
            <div className="flex flex-wrap gap-2"><Button type="submit" isLoading={saving} disabled={!dirty || !countryCodes.length}>Save details</Button><Button type="button" variant="outline" disabled={saving} onClick={() => { setTitle(itinerary.title); setStartDate(dateOnly(itinerary.startDate)); setCountryCodes(itinerary.countries.map((country) => country.code)); setDirty(false); }}>Reset</Button></div>
          </form>
        </Card>
        <Card title="Visibility" subtitle="Private trips never appear in public search. Public trips can be viewed and cloned by anyone.">
          <p className="mb-3 text-sm">Current: <strong>{itinerary.visibility}</strong></p>
          <div className="flex flex-wrap gap-2">{(['Private', 'Public'] as const).map((value) => <Button key={value} size="sm" variant={itinerary.visibility === value ? 'primary' : 'outline'} disabled={saving || dirty || itinerary.visibility === value} onClick={() => void setVisibility(value)}>{value}</Button>)}</div>
        </Card>
        <BudgetSummary budget={budget} converted={converted} conversionError={convertedError} onConvert={() => void convertBudget()} />
        <TransportPanel itinerary={itinerary} cityOptions={cityOptions} catalog={catalog} saving={saving || dirty} mutate={mutate} />
        <ItineraryHotelSearchPanel itineraryId={itinerary._id} cityGroups={itinerary.cityGroups} />
        <ItineraryFlightSearchPanel
          key={`${dateOnly(itinerary.startDate)}:${itinerary.days[0]?._id ?? ''}:${itinerary.days[0]?.cityId ?? ''}:${itinerary.days[itinerary.days.length - 1]?._id ?? ''}:${itinerary.days[itinerary.days.length - 1]?.date ?? ''}`}
          itineraryId={itinerary._id}
          startDate={dateOnly(itinerary.startDate)}
          lastDayDate={itinerary.days[itinerary.days.length - 1]?.date}
          destinationCity={itinerary.days[0]?.city}
        />
        <Card title="Export"><p className="mb-4 text-sm text-zinc-600 dark:text-zinc-300">Download a PDF of the saved itinerary and its current budget.</p><Button className="w-full" variant="outline" disabled={dirty} isLoading={exporting} onClick={() => void exportPdf()}>Download PDF</Button></Card>
        <Card title="Delete itinerary"><p className="mb-4 text-sm text-zinc-600 dark:text-zinc-300">This permanently removes its days and planning data.</p><Button variant="danger" disabled={saving || dirty} onClick={() => void deleteThisItinerary()}>Delete itinerary</Button></Card>
      </aside>
    </div>
  </Container></div></ItineraryAccess>;
}

function AddDayForm({ catalog, disabled, onSubmit }: { catalog?: ReferenceCatalog; disabled: boolean; onSubmit: (input: {cityId:string;notes:string}, onFieldErrors: (errors: ApiFieldErrors) => void) => Promise<boolean> }) {
  const [cityId, setCityId] = useState(''); const [notes, setNotes] = useState(''); const [fieldErrors, setFieldErrors] = useState<ApiFieldErrors>({});
  return <Card title="Add a day" subtitle="Days are numbered and dated by the server from the trip start date."><form className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={(event) => { event.preventDefault(); if (!cityId) { setFieldErrors((current) => ({ ...current, cityId: 'Choose a city for this day.' })); return; } void onSubmit({ cityId, notes }, setFieldErrors).then((saved) => { if (saved) { setCityId(''); setNotes(''); setFieldErrors({}); } }); }}>
    {catalog && <CityPicker id="new-day-city" label="City" catalog={catalog} value={cityId} onChange={(value) => { setCityId(value); setFieldErrors((current) => ({ ...current, cityId: '' })); }} error={fieldErrors.cityId} />}
    <TextField id="new-day-notes" label="Notes (optional)" value={notes} onChange={(event) => { setNotes(event.target.value); setFieldErrors((current) => ({ ...current, notes: '' })); }} error={fieldErrors.notes} />
    <Button type="submit" disabled={disabled}>{disabled ? 'Day limit reached' : 'Add day'}</Button>
  </form></Card>;
}

function DayCard({ itineraryId, day, index, dayCount, catalog, saving, onDirty, mutate, onError, bookingLinks, flightBookings, hotelReservations, bookingOptionsLoading, bookingLinksError, onRetryBookingLinks }: {
  itineraryId: string; day: Itinerary['days'][number]; index: number; dayCount: number;
  catalog?: ReferenceCatalog; saving: boolean; onDirty: () => void;
  mutate: (action: () => Promise<unknown>, message: string, onFieldErrors?: (errors: ApiFieldErrors) => void) => Promise<boolean>;
  onError: (message: string) => void;
  bookingLinks: ItineraryBookingLink[]; flightBookings: FlightBookingRecord[]; hotelReservations: HotelReservation[];
  bookingOptionsLoading: boolean; bookingLinksError: string; onRetryBookingLinks: () => void;
}) {
  const [cityId, setCityId] = useState(day.cityId); const [notes, setNotes] = useState(day.notes ?? '');
  const [editing, setEditing] = useState(false);
  const [activityName, setActivityName] = useState(''); const [activityDescription, setActivityDescription] = useState('');
  const [activityTime, setActivityTime] = useState(''); const [activityCost, setActivityCost] = useState(''); const [activityCurrency, setActivityCurrency] = useState('');
  const [editCurrency, setEditCurrency] = useState('');
  const [budgetCategory, setBudgetCategory] = useState<(typeof BUDGET_CATEGORIES)[number]>('Food'); const [budgetAmount, setBudgetAmount] = useState(''); const [budgetCurrency, setBudgetCurrency] = useState('');
  const [editBudgetId, setEditBudgetId] = useState(''); const [editBudgetCategory, setEditBudgetCategory] = useState<(typeof BUDGET_CATEGORIES)[number]>('Food'); const [editBudgetAmount, setEditBudgetAmount] = useState(''); const [editBudgetCurrency, setEditBudgetCurrency] = useState('');
  const [editActivityId, setEditActivityId] = useState('');
  const [dayFieldErrors, setDayFieldErrors] = useState<ApiFieldErrors>({});
  const [addActivityErrors, setAddActivityErrors] = useState<ApiFieldErrors>({});
  const [editActivityErrors, setEditActivityErrors] = useState<ApiFieldErrors>({});
  const [addBudgetErrors, setAddBudgetErrors] = useState<ApiFieldErrors>({});
  const [editBudgetErrors, setEditBudgetErrors] = useState<ApiFieldErrors>({});
  const cityAttractions = getCityAttractionSuggestions(cityId, catalog?.attractions ?? [], day.activities.map((activity) => activity.name));

  async function removeDay() {
    if (await confirmAction({ title: `Delete Day ${day.dayNumber}?`, description: 'Its activities and budget entries will also be removed.', confirmLabel: 'Delete day' })) await mutate(() => deleteItineraryDay(itineraryId, day._id), 'Day deleted.');
  }
  async function addNewActivity(event: FormEvent) {
    event.preventDefault();
    setAddActivityErrors({});
    const amount = activityCost === '' ? undefined : Number(activityCost);
    const localErrors: ApiFieldErrors = {};
    if (!activityName.trim()) localErrors.name = 'Enter an activity name.';
    if (amount !== undefined && (!Number.isFinite(amount) || amount < 0)) localErrors.cost = 'Enter a non-negative cost.';
    if (amount !== undefined && !activityCurrency.trim()) localErrors.costCurrency = 'Choose the cost currency.';
    if (Object.keys(localErrors).length) { setAddActivityErrors(localErrors); return; }
    const input: ActivityInput = { name: activityName.trim(), description: activityDescription };
    if (activityTime) input.time = activityTime;
    if (amount !== undefined) { input.cost = amount; input.costCurrency = activityCurrency.trim().toUpperCase(); }
    const saved = await mutate(() => addActivity(itineraryId, day._id, input), 'Activity added.', setAddActivityErrors);
    if (saved) { setActivityName(''); setActivityDescription(''); setActivityTime(''); setActivityCost(''); setActivityCurrency(''); }
  }
  async function saveActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEditActivityErrors({});
    const form = new FormData(event.currentTarget);
    const input: ActivityInput = { name: String(form.get('name')).trim(), description: String(form.get('description') ?? '') };
    const time = String(form.get('time') ?? ''); const cost = String(form.get('cost') ?? ''); const currency = String(form.get('currency') ?? '').trim().toUpperCase();
    const amount = cost === '' ? undefined : Number(cost);
    const localErrors: ApiFieldErrors = {};
    if (!input.name) localErrors.name = 'Enter an activity name.';
    if (amount !== undefined && (!Number.isFinite(amount) || amount < 0)) localErrors.cost = 'Enter a non-negative cost.';
    if (amount !== undefined && !currency) localErrors.costCurrency = 'Choose the cost currency.';
    if (Object.keys(localErrors).length) { setEditActivityErrors(localErrors); return; }
    input.time = time || null;
    if (amount === undefined) { input.cost = null; input.costCurrency = null; } else { input.cost = amount; input.costCurrency = currency; }
    if (await mutate(() => updateActivity(editActivityId, input), 'Activity updated.', setEditActivityErrors)) setEditActivityId('');
  }
  async function addNewBudget(event: FormEvent) {
    event.preventDefault();
    setAddBudgetErrors({});
    const amount = Number(budgetAmount);
    if (!budgetAmount || !Number.isFinite(amount) || amount < 0 || !budgetCurrency.trim()) {
      setAddBudgetErrors({ amount: !budgetAmount || !Number.isFinite(amount) || amount < 0 ? 'Enter a non-negative amount.' : '', currency: budgetCurrency.trim() ? '' : 'Choose a currency.' });
      return;
    }
    if (await mutate(() => addBudgetEntry(itineraryId, day._id, { category: budgetCategory, amount, currency: budgetCurrency.trim().toUpperCase() }), 'Budget item added.', setAddBudgetErrors)) setBudgetAmount('');
  }
  async function saveBudgetEdit(event: FormEvent<HTMLFormElement>, entryId: string) {
    event.preventDefault();
    setEditBudgetErrors({});
    const amount = Number(editBudgetAmount);
    if (!editBudgetAmount || !Number.isFinite(amount) || amount < 0 || !editBudgetCurrency.trim()) {
      setEditBudgetErrors({ amount: !editBudgetAmount || !Number.isFinite(amount) || amount < 0 ? 'Enter a non-negative amount.' : '', currency: editBudgetCurrency.trim() ? '' : 'Choose a currency.' });
      return;
    }
    if (await mutate(() => updateBudgetEntry(entryId, {
      category: editBudgetCategory,
      amount,
      currency: editBudgetCurrency.trim().toUpperCase(),
    }), 'Budget item updated.', setEditBudgetErrors)) setEditBudgetId('');
  }
  async function removeActivity(activityId: string, name: string) {
    if (!await confirmAction({ title: `Delete “${name}”?`, description: 'The activity and its attached images will be removed.', confirmLabel: 'Delete activity' })) return;
    try {
      const { images } = await listActivityImages(activityId);
      for (const image of images) await removeActivityImage(activityId, image.id);
      await mutate(() => deleteActivity(activityId), 'Activity and attached images deleted.');
    } catch (cause) { onError(readableError(cause, 'The activity or one of its images could not be removed.')); }
  }

  return <Card className="scroll-mt-24" aria-labelledby={`day-heading-${day._id}`}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id={`day-heading-${day._id}`} className="text-xl font-semibold">Day {day.dayNumber}: {day.city.name}</h2><p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{new Date(`${day.date}T12:00:00`).toLocaleDateString()} · {day.city.country_code}</p></div><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" aria-label={`Move day ${day.dayNumber} up`} disabled={saving || index === 0} onClick={() => void mutate(() => reorderItineraryDay(itineraryId, day._id, index), 'Day order updated.')}>Move up</Button><Button size="sm" variant="outline" aria-label={`Move day ${day.dayNumber} down`} disabled={saving || index === dayCount - 1} onClick={() => void mutate(() => reorderItineraryDay(itineraryId, day._id, index + 2), 'Day order updated.')}>Move down</Button><Button size="sm" variant="outline" disabled={saving} onClick={() => setEditing((value) => !value)}>{editing ? 'Cancel edit' : 'Edit day'}</Button><Button size="sm" variant="danger" disabled={saving} onClick={() => void removeDay()}>Delete day</Button></div></div>
    {editing ? <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={async (event) => { event.preventDefault(); setDayFieldErrors({}); const saved = await mutate(() => updateItineraryDay(itineraryId, day._id, { cityId, notes }), 'Day updated.', setDayFieldErrors); if (saved) setEditing(false); }}>
      {catalog && <CityPicker id={`edit-city-${day._id}`} label="City" catalog={catalog} value={cityId} onChange={(value) => { setCityId(value); setDayFieldErrors((current) => ({ ...current, cityId: '' })); onDirty(); }} error={dayFieldErrors.cityId} />}<TextField id={`edit-notes-${day._id}`} label="Notes" value={notes} onChange={(event) => { setNotes(event.target.value); setDayFieldErrors((current) => ({ ...current, notes: '' })); onDirty(); }} error={dayFieldErrors.notes} /><div className="sm:col-span-2"><Button type="submit" isLoading={saving}>Save day</Button></div>
    </form> : day.notes && <p className="mt-3 text-sm text-zinc-700 dark:text-zinc-200">{day.notes}</p>}

    {cityAttractions.length > 0 && <section className="mt-5 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-700 dark:bg-zinc-800/40" aria-label={`Things to do in ${day.city.name}`}><h3 className="font-semibold">Things to do in {catalog?.cities.find((city) => city.city_id === cityId)?.name ?? day.city.name}</h3><p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">Ideas from WAYORA’s attraction directory. Choose one to add it to your activity draft.</p><ul className="mt-3 flex flex-wrap gap-2">{cityAttractions.map((attraction) => <li key={attraction.attraction_id}><Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setActivityName(attraction.name)}>{attraction.name} · Add</Button></li>)}</ul></section>}

    <section className="mt-6 border-t border-zinc-200 pt-5 dark:border-zinc-700" aria-label={`Activities for day ${day.dayNumber}`}><h3 className="font-semibold">Activities</h3>{day.activities.length ? <ul className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-700">{day.activities.map((activity, activityIndex) => <li key={activity._id} className="py-3">
      {editActivityId === activity._id ? <form className="grid gap-3 sm:grid-cols-2" noValidate onSubmit={saveActivity}><TextField id={`activity-name-${activity._id}`} name="name" label="Activity name" defaultValue={activity.name} maxLength={100} required error={editActivityErrors.name} /><TextField id={`activity-description-${activity._id}`} name="description" label="Description" defaultValue={activity.description} maxLength={2000} error={editActivityErrors.description} /><TextField id={`activity-time-${activity._id}`} name="time" label="Local time (optional)" type="time" defaultValue={activity.time ?? ''} error={editActivityErrors.time} /><TextField id={`activity-cost-${activity._id}`} name="cost" label="Cost (optional)" type="number" min="0" step="0.01" defaultValue={activity.cost ?? ''} error={editActivityErrors.cost} />{catalog && <CurrencySelect id={`activity-currency-${activity._id}`} name="currency" label="Currency" catalog={catalog} value={editCurrency} onChange={(value) => { setEditCurrency(value); setEditActivityErrors((current) => ({ ...current, costCurrency: '', currency: '' })); }} error={editActivityErrors.costCurrency ?? editActivityErrors.currency} />}<div className="flex gap-2"><Button type="submit" isLoading={saving}>Save activity</Button><Button type="button" variant="outline" onClick={() => { setEditActivityId(''); setEditActivityErrors({}); }}>Cancel</Button></div></form> : <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-medium">{activity.name}</p>{activity.description && <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{activity.description}</p>}<p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">{activity.time || 'Time not set'}{activity.cost != null ? ` · ${activity.cost.toFixed(2)} ${activity.costCurrency ?? '(currency unresolved)'}` : ''}</p></div><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" aria-label={`Move ${activity.name} up`} disabled={saving || activityIndex === 0} onClick={() => void mutate(() => reorderItineraryActivity(itineraryId, day._id, activity._id, activityIndex), 'Activity order updated.')}>Move up</Button><Button size="sm" variant="outline" aria-label={`Move ${activity.name} down`} disabled={saving || activityIndex === day.activities.length - 1} onClick={() => void mutate(() => reorderItineraryActivity(itineraryId, day._id, activity._id, activityIndex + 2), 'Activity order updated.')}>Move down</Button><Button size="sm" variant="outline" disabled={saving} onClick={() => { setEditCurrency(activity.costCurrency ?? ''); setEditActivityErrors({}); setEditActivityId(activity._id); }}>Edit</Button><Button size="sm" variant="danger" disabled={saving} onClick={() => void removeActivity(activity._id, activity.name)}>Delete</Button></div></div>}
      <ActivityImages activityId={activity._id} activityName={activity.name} disabled={saving} />
    </li>)}</ul> : <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">No activities planned for this day.</p>}
    <form noValidate onSubmit={addNewActivity} className="mt-4 grid gap-3 rounded-lg bg-zinc-50 p-4 dark:bg-zinc-800/60 sm:grid-cols-2"><h4 className="sm:col-span-2 font-medium">Add activity</h4><TextField id={`new-activity-name-${day._id}`} label="Name" value={activityName} maxLength={100} onChange={(event) => { setActivityName(event.target.value); setAddActivityErrors((current) => ({ ...current, name: '' })); }} required error={addActivityErrors.name} /><TextField id={`new-activity-description-${day._id}`} label="Description" value={activityDescription} maxLength={2000} onChange={(event) => { setActivityDescription(event.target.value); setAddActivityErrors((current) => ({ ...current, description: '' })); }} error={addActivityErrors.description} /><TextField id={`new-activity-time-${day._id}`} label="Local time (optional)" type="time" value={activityTime} onChange={(event) => { setActivityTime(event.target.value); setAddActivityErrors((current) => ({ ...current, time: '' })); }} error={addActivityErrors.time} /><TextField id={`new-activity-cost-${day._id}`} label="Cost (optional)" type="number" min="0" step="0.01" value={activityCost} onChange={(event) => { setActivityCost(event.target.value); setAddActivityErrors((current) => ({ ...current, cost: '', costCurrency: '' })); }} error={addActivityErrors.cost} />{catalog && <CurrencySelect id={`new-activity-currency-${day._id}`} label="Currency" catalog={catalog} value={activityCurrency} onChange={(value) => { setActivityCurrency(value); setAddActivityErrors((current) => ({ ...current, costCurrency: '', currency: '' })); }} disabled={!activityCost} error={addActivityErrors.costCurrency ?? addActivityErrors.currency} />}<div className="sm:col-span-2"><Button type="submit" isLoading={saving}>Add activity</Button></div></form>
    </section>

    <section className="mt-6 border-t border-zinc-200 pt-5 dark:border-zinc-700" aria-label={`Budget for day ${day.dayNumber}`}><h3 className="font-semibold">Day budget</h3>{day.budgetEntries.length ? <ul className="mt-2 space-y-3">{day.budgetEntries.map((entry, entryIndex) => <li key={entry._id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-700">{editBudgetId === entry._id ? (
      <form className="grid gap-3 sm:grid-cols-2" noValidate onSubmit={(event) => void saveBudgetEdit(event, entry._id)}>
        <Combobox id={`edit-budget-category-${entry._id}`} label="Category" value={editBudgetCategory} onChange={(value) => { setEditBudgetCategory(value as (typeof BUDGET_CATEGORIES)[number]); setEditBudgetErrors((current) => ({ ...current, category: '' })); }} options={BUDGET_CATEGORIES.map((category) => ({ value: category, label: category }))} searchPlaceholder="Search categories" error={editBudgetErrors.category} />
        <TextField id={`edit-budget-amount-${entry._id}`} label="Amount" type="number" min="0" step="0.01" value={editBudgetAmount} onChange={(event) => { setEditBudgetAmount(event.target.value); setEditBudgetErrors((current) => ({ ...current, amount: '' })); }} required error={editBudgetErrors.amount} />
        {catalog && <CurrencySelect id={`edit-budget-currency-${entry._id}`} label="Currency" catalog={catalog} value={editBudgetCurrency} onChange={(value) => { setEditBudgetCurrency(value); setEditBudgetErrors((current) => ({ ...current, currency: '' })); }} error={editBudgetErrors.currency} />}
        <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" size="sm" isLoading={saving}>Save budget item</Button><Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setEditBudgetId('')}>Cancel</Button></div>
      </form>
    ) : <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span>{entry.category}: {entry.amount.toFixed(2)} {entry.currency}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={saving} aria-label={`Edit ${entry.category} budget item ${entryIndex + 1}`} onClick={() => { setEditBudgetId(entry._id); setEditBudgetCategory(entry.category as (typeof BUDGET_CATEGORIES)[number]); setEditBudgetAmount(String(entry.amount)); setEditBudgetCurrency(entry.currency); }}>Edit</Button><Button size="sm" variant="danger" disabled={saving} onClick={() => { void confirmAction({ title: 'Remove this budget item?', description: 'This item will be removed from the day budget.', confirmLabel: 'Remove item' }).then((confirmed) => { if (confirmed) void mutate(() => deleteBudgetEntry(entry._id), 'Budget item removed.'); }); }}>Remove</Button></div></div>}</li>)}</ul> : <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">No manual budget items.</p>}
      <form noValidate onSubmit={addNewBudget} className="mt-4 grid gap-3 sm:grid-cols-3"><Combobox id={`budget-category-${day._id}`} label="Category" value={budgetCategory} onChange={(value) => { setBudgetCategory(value as (typeof BUDGET_CATEGORIES)[number]); setAddBudgetErrors((current) => ({ ...current, category: '' })); }} options={BUDGET_CATEGORIES.map((category) => ({ value: category, label: category }))} searchPlaceholder="Search categories" error={addBudgetErrors.category} /><TextField id={`budget-amount-${day._id}`} label="Amount" type="number" min="0" step="0.01" value={budgetAmount} onChange={(event) => { setBudgetAmount(event.target.value); setAddBudgetErrors((current) => ({ ...current, amount: '' })); }} required error={addBudgetErrors.amount} />{catalog && <CurrencySelect id={`budget-currency-${day._id}`} label="Currency" catalog={catalog} value={budgetCurrency} onChange={(value) => { setBudgetCurrency(value); setAddBudgetErrors((current) => ({ ...current, currency: '' })); }} error={addBudgetErrors.currency} />}<div className="sm:col-span-3"><Button type="submit" isLoading={saving}>Add budget item</Button></div></form>
    </section>
    <DayBookingLinks itineraryId={itineraryId} dayId={day._id} dayNumber={day.dayNumber} saving={saving} mutate={mutate} links={bookingLinks} flights={flightBookings} hotels={hotelReservations} loading={bookingOptionsLoading} loadError={bookingLinksError} onRetry={onRetryBookingLinks} />
  </Card>;
}

function DayBookingLinks({ itineraryId, dayId, dayNumber, saving, mutate, links, flights, hotels, loading, loadError, onRetry }: {
  itineraryId: string; dayId: string; dayNumber: number; saving: boolean;
  mutate: (action: () => Promise<unknown>, message: string) => Promise<boolean>;
  links: ItineraryBookingLink[]; flights: FlightBookingRecord[]; hotels: HotelReservation[];
  loading: boolean; loadError: string; onRetry: () => void;
}) {
  const [bookingType, setBookingType] = useState<'flight' | 'hotel'>('flight');
  const [bookingId, setBookingId] = useState('');
  const [localError, setLocalError] = useState('');
  const eligibleFlights = flights.filter((booking) => booking.status === 'Confirmed' || booking.status === 'Completed');
  const eligibleHotels = hotels.filter((booking) => booking.status === 'Confirmed' || booking.status === 'Completed');
  const linkedKeys = new Set(links.map((link) => `${link.bookingType}:${link.bookingId}`));
  const flightOptions = eligibleFlights.filter((booking) => !linkedKeys.has(`flight:${booking.id}`)).map((booking) => ({
    value: booking.id,
    label: `${booking.bookingReference} · ${booking.segments.map((segment) => `${segment.flight.flightNumber} ${segment.flight.departureAirport}–${segment.flight.arrivalAirport}`).join(' / ')}`,
  }));
  const hotelOptions = eligibleHotels.filter((booking) => !linkedKeys.has(`hotel:${booking.id}`)).map((booking) => ({
    value: booking.id,
    label: `${booking.bookingReference} · ${booking.hotelName || booking.city.name} · ${booking.checkIn}–${booking.checkOut}`,
  }));
  const options = bookingType === 'flight' ? flightOptions : hotelOptions;
  const dayLinks = links.filter((link) => link.dayId === dayId);

  function linkLabel(link: ItineraryBookingLink) {
    if (link.bookingType === 'flight') {
      const booking = flights.find((item) => item.id === link.bookingId);
      return booking ? `${booking.bookingReference} · ${booking.segments.map((segment) => `${segment.flight.flightNumber} ${segment.flight.departureAirport}–${segment.flight.arrivalAirport}`).join(' / ')}` : 'Flight booking details unavailable';
    }
    const booking = hotels.find((item) => item.id === link.bookingId);
    return booking ? `${booking.bookingReference} · ${booking.hotelName || booking.city.name} · ${booking.checkIn}–${booking.checkOut}` : 'Hotel booking details unavailable';
  }

  async function addLink() {
    if (!bookingId) { setLocalError('Choose a confirmed booking to link.'); return; }
    setLocalError('');
    const saved = await mutate(() => addItineraryBookingLink(itineraryId, { dayId, bookingType, bookingId }), `Booking linked to Day ${dayNumber}.`);
    if (saved) setBookingId('');
  }

  return <section className="mt-6 border-t border-zinc-200 pt-5 dark:border-zinc-700" aria-label={`Bookings for day ${dayNumber}`}>
    <h3 className="font-semibold">Linked bookings</h3>
    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">Link a confirmed or completed booking. Its full total is included in this day’s budget.</p>
    {loadError ? <div className="mt-3"><FeedbackMessage tone="error" title="Bookings unavailable" action={<Button size="sm" variant="outline" onClick={onRetry}>Try again</Button>}>{loadError}</FeedbackMessage></div> : loading ? <div className="mt-3" role="status"><Spinner label="Loading your bookings…" /></div> : <>
      {dayLinks.length ? <ul className="mt-3 space-y-2">{dayLinks.map((link) => <li key={link._id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-700"><span><strong>{link.bookingType === 'flight' ? 'Flight' : 'Hotel'}:</strong> {linkLabel(link)}</span><Button size="sm" variant="outline" disabled={saving} onClick={() => { setLocalError(''); void mutate(() => removeItineraryBookingLink(itineraryId, link._id), 'Booking unlinked.'); }}>Unlink</Button></li>)}</ul> : <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-300">No bookings linked to this day.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(8rem,0.65fr)_minmax(0,1.35fr)_auto] sm:items-end">
        <Combobox id={`booking-type-${dayId}`} label="Booking type" value={bookingType} onChange={(value) => { setBookingType(value as 'flight' | 'hotel'); setBookingId(''); setLocalError(''); }} options={[{ value: 'flight', label: 'Flight' }, { value: 'hotel', label: 'Hotel' }]} searchPlaceholder="Choose type" />
        <Combobox id={`booking-choice-${dayId}`} label={bookingType === 'flight' ? 'Confirmed flight booking' : 'Confirmed hotel booking'} value={bookingId} onChange={(value) => { setBookingId(value); setLocalError(''); }} options={options} placeholder={options.length ? 'Choose a booking' : 'No eligible bookings available'} searchPlaceholder="Search bookings" disabled={saving || !options.length} error={localError} />
        <Button type="button" disabled={saving || !bookingId} isLoading={saving} onClick={() => void addLink()}>Link booking</Button>
      </div>
      {!options.length && <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-300">Only bookings with Confirmed or Completed status can be linked. Each booking can be linked once in this itinerary.</p>}
    </>}
  </section>;
}

function ActivityImages({ activityId, activityName, disabled }: { activityId: string; activityName: string; disabled: boolean }) {
  const [images,setImages]=useState<Array<{id:string;url:string;size:number}>>([]);
  const [loading,setLoading]=useState(true); const [uploading,setUploading]=useState(false); const [localError,setLocalError]=useState(''); const [fileError,setFileError]=useState(''); const [retry,setRetry]=useState(0);
  useEffect(()=>{let active=true;listActivityImages(activityId).then(({images:result})=>{if(active){setImages(result);setLocalError('');}}).catch((cause)=>{if(active){const message=(cause as {message?:string|string[]})?.message;setLocalError(Array.isArray(message)?message.join(' '):message||'Images could not be loaded.');}}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[activityId,retry]);
  async function upload(event:FormEvent<HTMLFormElement>){event.preventDefault();const form=event.currentTarget;const input=form.querySelector<HTMLInputElement>('input[type="file"]');const files=Array.from(input?.files??[]);setFileError('');if(!files.length){setFileError('Choose at least one image to upload.');return;}const issue=files.find((file)=>!['image/jpeg','image/png'].includes(file.type)||file.size>5*1024*1024);if(issue){setFileError('Choose JPG or PNG images, each no larger than 5 MiB.');return;}if(images.length+files.length>5){setFileError('An activity can have up to five images.');return;}setUploading(true);setLocalError('');try{await uploadActivityImages(activityId,files);if(input)input.value='';setRetry((value)=>value+1);}catch(cause){const errors=apiFieldErrors(cause);setFileError(errors.files ?? errors.images ?? 'Images could not be uploaded.');}finally{setUploading(false);}}
  async function remove(imageId:string){if(!await confirmAction({title:'Remove this image?',description:`The image will be removed from ${activityName}.`,confirmLabel:'Remove image'}))return;setLocalError('');try{await removeActivityImage(activityId,imageId);setImages((current)=>current.filter((image)=>image.id!==imageId));}catch(cause){const message=(cause as {message?:string|string[]})?.message;setLocalError(Array.isArray(message)?message.join(' '):message||'Image could not be removed.');}}
  return <section className="mt-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-700" aria-label={`Images for ${activityName}`}>
    <h4 className="text-sm font-medium">Activity images <span className="font-normal text-zinc-600 dark:text-zinc-300">({images.length}/5)</span></h4>
    {loading?<p role="status" className="mt-2 text-sm">Loading images…</p>:images.length>0&&<ul className="mt-3 flex flex-wrap gap-3">{images.map((image,index)=><li key={image.id} className="flex flex-col gap-2"><Image src={image.url} alt={`${activityName}, image ${index+1}`} width={120} height={88} unoptimized className="h-20 w-28 rounded-md border border-zinc-200 object-cover dark:border-zinc-700" /><Button size="sm" variant="danger" disabled={disabled} onClick={()=>void remove(image.id)}>Remove image</Button></li>)}</ul>}
    <form onSubmit={upload} className="mt-3 flex flex-wrap items-end gap-3"><label htmlFor={`activity-images-${activityId}`} className="block text-sm font-medium">Add images<input id={`activity-images-${activityId}`} aria-invalid={fileError ? true : undefined} aria-describedby={fileError ? `activity-images-${activityId}-error` : undefined} onChange={()=>setFileError('')} className="mt-1 block max-w-full text-sm file:mr-3 file:min-h-10 file:rounded-md file:border-0 file:bg-zinc-100 file:px-3 file:font-medium dark:file:bg-zinc-800" type="file" accept="image/jpeg,image/png" multiple disabled={disabled||uploading||images.length>=5} /></label><Button type="submit" size="sm" isLoading={uploading} disabled={disabled||loading||images.length>=5}>Upload</Button></form>
    {fileError&&<p id={`activity-images-${activityId}-error`} role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{fileError}</p>}
    {localError&&<p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{localError} <button type="button" className="ml-1 underline" onClick={()=>setRetry((value)=>value+1)}>Retry</button></p>}
  </section>;
}

function BudgetSummary({ budget, converted, conversionError, onConvert }: { budget: ItineraryBudgetSummary | null; converted: ConvertedItineraryBudget | null; conversionError: string; onConvert: () => void }) {
  return <Card title="Budget summary" subtitle="Totals are calculated by the server and kept separate by source currency.">
    {!budget ? <div role="status"><Spinner label="Loading budget totals…" /></div> : budget.byCurrency.length === 0 ? <p className="text-sm text-zinc-600 dark:text-zinc-300">No priced items yet.</p> : <ul className="space-y-4">{budget.byCurrency.map((item) => <li key={item.currency}><BudgetCurrencyBreakdown item={item} incomplete={budget.status === 'incomplete'} /></li>)}</ul>}
    {budget?.unresolvedCosts.length ? <p className="mt-3 text-sm text-amber-800 dark:text-amber-300">Some legacy activity costs have no currency and are excluded from known-currency totals.</p> : null}
    <Button className="mt-4 w-full" variant="outline" onClick={onConvert}>Convert to my preferred currency</Button>
    {conversionError && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{conversionError} Original values remain unchanged.</p>}
    {budget && budget.days.length > 0 && <details className="mt-4 border-t border-zinc-200 pt-3 dark:border-zinc-700"><summary className="cursor-pointer text-sm font-medium">Totals by day</summary><ul className="mt-3 space-y-4">{budget.days.map((day) => <li key={day.dayId} className="text-sm"><p className="mb-2 font-medium">Day {day.dayNumber} · {day.date}</p>{day.byCurrency.length ? <ul className="space-y-3">{day.byCurrency.map((item) => <li key={item.currency}><BudgetCurrencyBreakdown item={item} incomplete={day.status === 'incomplete'} /></li>)}</ul> : <p className="text-zinc-600 dark:text-zinc-300">No priced items.</p>}</li>)}</ul></details>}
    {converted && <div className="mt-4 rounded-lg border border-zinc-200 p-3 dark:border-zinc-700"><h4 className="font-medium">Converted total · {converted.conversion.targetCurrency}</h4><p className="mt-1 text-lg font-semibold">{converted.conversion.total} {converted.conversion.targetCurrency}</p><p className="mt-2 text-xs text-zinc-600 dark:text-zinc-300">{converted.conversion.rateDate ? `Rate date: ${converted.conversion.rateDate}` : 'No foreign exchange rate was required.'}{converted.conversion.stale ? ' · Cached rate data is being used.' : ''}</p>{converted.conversion.appliedRates.length>0&&<ul className="mt-2 space-y-1 text-xs text-zinc-600 dark:text-zinc-300">{converted.conversion.appliedRates.map((rate,index)=><li key={`${rate.sourceCurrency}-${rate.targetCurrency}-${index}`}>{rate.sourceCurrency} → {rate.targetCurrency}: {rate.numerator}/{rate.denominator}{rate.rateDate?` · ${rate.rateDate}`:''}</li>)}</ul>}<p className="mt-2 text-xs text-zinc-600 dark:text-zinc-300">Rounding: {converted.conversion.rounding}</p><details className="mt-2"><summary className="cursor-pointer text-sm font-medium">Converted totals by day</summary><ul className="mt-2 space-y-1 text-sm">{converted.conversion.days.map((day)=><li key={day.dayId}>Day {day.dayNumber}: {day.total} {converted.conversion.targetCurrency}</li>)}</ul></details>{converted.conversion.status === 'incomplete' && <p className="mt-2 text-sm text-amber-800 dark:text-amber-300">Some source costs remain unresolved.</p>}</div>}
  </Card>;
}

function BudgetCurrencyBreakdown({ item, incomplete }: { item: ItineraryBudgetSummary['byCurrency'][number]; incomplete: boolean }) {
  return <div>
    <p className="flex justify-between gap-3"><span>{item.currency}{incomplete ? ' · incomplete' : ''} total</span><strong>{item.total}</strong></p>
    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-zinc-600 dark:text-zinc-300">
      {Object.entries(item.categories).map(([category, amount]) => <div key={category} className="contents"><dt>{category}</dt><dd className="text-right">{amount}</dd></div>)}
      <dt>Intercity transport</dt><dd className="text-right">{item.intercityTransport}</dd>
    </dl>
  </div>;
}

function TransportPanel({ itinerary, cityOptions, catalog, saving, mutate }: { itinerary: Itinerary; cityOptions: Array<{city_id:string;name:string;country_code:string}>; catalog?: ReferenceCatalog; saving:boolean; mutate:(action:()=>Promise<unknown>,message:string,onFieldErrors?: (errors: ApiFieldErrors) => void)=>Promise<boolean> }) {
  const [mode,setMode]=useState(''); const [fromCityId,setFrom]=useState(''); const [toCityId,setTo]=useState(''); const [dayId,setDay]=useState(''); const [amount,setAmount]=useState(''); const [currency,setCurrency]=useState('');
  const [editingId,setEditingId]=useState(''); const [editMode,setEditMode]=useState(''); const [editFromCityId,setEditFromCityId]=useState(''); const [editToCityId,setEditToCityId]=useState(''); const [editDayId,setEditDayId]=useState(''); const [editAmount,setEditAmount]=useState(''); const [editCurrency,setEditCurrency]=useState('');
  const [addErrors,setAddErrors]=useState<ApiFieldErrors>({}); const [editErrors,setEditErrors]=useState<ApiFieldErrors>({});
  async function saveEdit(event:FormEvent<HTMLFormElement>,entryId:string){event.preventDefault();const value=Number(editAmount);const local:ApiFieldErrors={};if(!editMode.trim())local.mode='Enter a transport mode.';if(!editFromCityId)local.fromCityId='Choose a departure city.';if(!editToCityId)local.toCityId='Choose an arrival city.';if(!editDayId)local.dayId='Choose the itinerary day for this cost.';if(!editAmount||!Number.isFinite(value)||value<0)local.amount='Enter a non-negative cost.';if(!editCurrency.trim())local.currency='Choose a currency.';setEditErrors(local);if(Object.keys(local).length)return;const saved=await mutate(()=>updateTransportCost(entryId,{mode:editMode.trim(),fromCityId:editFromCityId,toCityId:editToCityId,dayId:editDayId,amount:value,currency:editCurrency.trim().toUpperCase()}),'Transport cost updated.',setEditErrors);if(saved)setEditingId('');}
  async function addTransport(event:FormEvent<HTMLFormElement>){event.preventDefault();const value=Number(amount);const local:ApiFieldErrors={};if(!mode.trim())local.mode='Enter a transport mode.';if(!fromCityId)local.fromCityId='Choose a departure city.';if(!toCityId)local.toCityId='Choose an arrival city.';if(!dayId)local.dayId='Choose the itinerary day for this cost.';if(!amount||!Number.isFinite(value)||value<0)local.amount='Enter a non-negative cost.';if(!currency.trim())local.currency='Choose a currency.';setAddErrors(local);if(Object.keys(local).length)return;const saved=await mutate(()=>addTransportCost(itinerary._id,{mode:mode.trim(),fromCityId,toCityId,amount:value,currency:currency.trim().toUpperCase(),dayId}),'Transport cost added.',setAddErrors);if(saved){setMode('');setAmount('');setFrom('');setTo('');setDay('');setCurrency('');}}
  return <Card title="Intercity transport" subtitle="Transport is included separately in server-calculated budget totals.">
    {itinerary.transportCosts.length ? <ul className="mb-4 space-y-3">{itinerary.transportCosts.map((entry,entryIndex) => <li key={entry._id} className="border-b border-zinc-200 pb-3 text-sm dark:border-zinc-700">{editingId===entry._id ? <form className="grid gap-3 sm:grid-cols-2" noValidate onSubmit={(event)=>void saveEdit(event,entry._id)}>
      <TextField id={`edit-transport-mode-${entry._id}`} label="Mode" hint="For example, train or ferry" value={editMode} maxLength={50} onChange={(event)=>{setEditMode(event.target.value);setEditErrors((current)=>({...current,mode:''}));}} required error={editErrors.mode} />
      {catalog&&<><CityPicker id={`edit-transport-from-${entry._id}`} label="From" catalog={catalog} value={editFromCityId} onChange={(value)=>{setEditFromCityId(value);setEditErrors((current)=>({...current,fromCityId:''}));}} error={editErrors.fromCityId} /><CityPicker id={`edit-transport-to-${entry._id}`} label="To" catalog={catalog} value={editToCityId} onChange={(value)=>{setEditToCityId(value);setEditErrors((current)=>({...current,toCityId:''}));}} error={editErrors.toCityId} /></>}
      <Combobox id={`edit-transport-day-${entry._id}`} label="Budget day" value={editDayId} onChange={(value)=>{setEditDayId(value);setEditErrors((current)=>({...current,dayId:''}));}} required error={editErrors.dayId} placeholder="Choose a day" searchPlaceholder="Search days" options={itinerary.days.map((day)=>({value:day._id,label:`Day ${day.dayNumber} · ${day.city.name}`}))} />
      <TextField id={`edit-transport-amount-${entry._id}`} label="Cost" type="number" min="0" step="0.01" value={editAmount} onChange={(event)=>{setEditAmount(event.target.value);setEditErrors((current)=>({...current,amount:''}));}} required error={editErrors.amount} />
      {catalog&&<CurrencySelect id={`edit-transport-currency-${entry._id}`} label="Currency" catalog={catalog} value={editCurrency} onChange={(value)=>{setEditCurrency(value);setEditErrors((current)=>({...current,currency:''}));}} error={editErrors.currency} />}
      <div className="flex flex-wrap gap-2 sm:col-span-2"><Button size="sm" type="submit" isLoading={saving}>Save transport cost</Button><Button size="sm" type="button" variant="outline" disabled={saving} onClick={()=>{setEditingId('');setEditErrors({});}}>Cancel</Button></div>
    </form> : <div className="flex flex-wrap items-start justify-between gap-3"><span><strong>{entry.mode}</strong><br />{cityOptions.find((city) => city.city_id === entry.fromCityId)?.name ?? 'Unknown city'} → {cityOptions.find((city) => city.city_id === entry.toCityId)?.name ?? 'Unknown city'}<br />{entry.amount.toFixed(2)} {entry.currency}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={saving} aria-label={`Edit transport cost ${entryIndex+1}`} onClick={()=>{setEditingId(entry._id);setEditMode(entry.mode);setEditFromCityId(entry.fromCityId);setEditToCityId(entry.toCityId);setEditDayId(entry.dayId);setEditAmount(String(entry.amount));setEditCurrency(entry.currency);}}>Edit</Button><Button size="sm" variant="danger" disabled={saving} onClick={() => { void confirmAction({ title: 'Remove this transport cost?', description: 'This cost will be removed from the itinerary budget.', confirmLabel: 'Remove cost' }).then((confirmed) => { if (confirmed) void mutate(() => deleteTransportCost(entry._id), 'Transport cost removed.'); }); }}>Remove</Button></div></div>}</li>)}</ul> : <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-300">No transport costs added.</p>}
    <form className="space-y-3" noValidate onSubmit={addTransport}>
      <TextField id="transport-mode" label="Mode" hint="For example, train or ferry" value={mode} maxLength={50} onChange={(event)=>{setMode(event.target.value);setAddErrors((current)=>({...current,mode:''}));}} required error={addErrors.mode} />
      <div className="grid grid-cols-2 gap-2">{catalog && <><CityPicker id="transport-from" label="From" catalog={catalog} value={fromCityId} onChange={(value)=>{setFrom(value);setAddErrors((current)=>({...current,fromCityId:''}));}} error={addErrors.fromCityId} /><CityPicker id="transport-to" label="To" catalog={catalog} value={toCityId} onChange={(value)=>{setTo(value);setAddErrors((current)=>({...current,toCityId:''}));}} error={addErrors.toCityId} /></>}</div>
      <Combobox id="transport-day" label="Budget day" value={dayId} onChange={(value)=>{setDay(value);setAddErrors((current)=>({...current,dayId:''}));}} required error={addErrors.dayId} placeholder="Choose a day" searchPlaceholder="Search days" options={itinerary.days.map((day) => ({ value: day._id, label: `Day ${day.dayNumber} · ${day.city.name}` }))} />
      <div className="grid grid-cols-2 gap-2"><TextField id="transport-amount" label="Cost" type="number" min="0" step="0.01" value={amount} onChange={(event)=>{setAmount(event.target.value);setAddErrors((current)=>({...current,amount:''}));}} required error={addErrors.amount} />{catalog && <CurrencySelect id="transport-currency" label="Currency" catalog={catalog} value={currency} onChange={(value)=>{setCurrency(value);setAddErrors((current)=>({...current,currency:''}));}} error={addErrors.currency} />}</div>
      <Button className="w-full" type="submit" isLoading={saving} disabled={!itinerary.days.length}>Add transport</Button>
    </form>
  </Card>;
}
