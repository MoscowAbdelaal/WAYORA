"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useParams } from "next/navigation";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { PageHeader } from "../../../components/layout/page-header";
import { Container } from "../../../components/layout/container";
import { SiteHeader } from "../../../components/layout/site-header";
import { itineraryApi, type Itinerary, type BudgetSummary, type ConvertedBudgetSummary, type Activity, type BudgetEntry } from "../../../lib/api/itineraries";

const categories: BudgetEntry["category"][] = ["Food", "Accommodation", "In-city Transport", "Activities"];

export default function ItineraryPlannerPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [trip, setTrip] = useState<Itinerary | null>(null);
  const [budget, setBudget] = useState<BudgetSummary | null>(null);
  const [converted, setConverted] = useState<ConvertedBudgetSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [title, setTitle] = useState("");
  const [countryInput, setCountryInput] = useState("");
  const [startDate, setStartDate] = useState("");
  const [dayCity, setDayCity] = useState("");
  const [dayNotes, setDayNotes] = useState("");
  const [activityDay, setActivityDay] = useState("");
  const [activityName, setActivityName] = useState("");
  const [activityDescription, setActivityDescription] = useState("");
  const [activityTime, setActivityTime] = useState("");
  const [activityCost, setActivityCost] = useState("");
  const [activityCurrency, setActivityCurrency] = useState("");
  const [budgetDay, setBudgetDay] = useState("");
  const [budgetCategory, setBudgetCategory] = useState<BudgetEntry["category"]>("Food");
  const [budgetAmount, setBudgetAmount] = useState("");
  const [budgetCurrency, setBudgetCurrency] = useState("");
  const [transportMode, setTransportMode] = useState("");
  const [transportFrom, setTransportFrom] = useState("");
  const [transportTo, setTransportTo] = useState("");
  const [transportDay, setTransportDay] = useState("");
  const [transportAmount, setTransportAmount] = useState("");
  const [transportCurrency, setTransportCurrency] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const data = await itineraryApi.get(id);
      setTrip(data); setTitle(data.title); setCountryInput(data.countries.map((country) => country.code).join(", "));
      setStartDate(data.startDate.slice(0, 10));
      setBudgetDay((current) => data.days.some((day) => day._id === current) ? current : data.days[0]?._id || "");
      setActivityDay((current) => data.days.some((day) => day._id === current) ? current : data.days[0]?._id || "");
      setTransportDay((current) => data.days.some((day) => day._id === current) ? current : data.days[0]?._id || "");
      const summary = await itineraryApi.budgetSummary(id);
      setBudget(summary);
      setConverted(null);
    } catch (err) { setError((err as { message?: string }).message ?? "Could not load itinerary."); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const hasUnsavedChanges = Boolean(trip && (
    title !== trip.title ||
    countryInput !== trip.countries.map((country) => country.code).join(", ") ||
    startDate !== trip.startDate.slice(0, 10) ||
    dayCity.trim() || dayNotes.trim() || activityName.trim() || activityDescription.trim() ||
    activityTime || activityCost || activityCurrency.trim() || budgetAmount || budgetCurrency.trim() || transportMode.trim() || transportFrom.trim() ||
    transportTo.trim() || transportAmount || transportCurrency.trim()
  ));

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warnBeforeLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeave);
    return () => window.removeEventListener("beforeunload", warnBeforeLeave);
  }, [hasUnsavedChanges]);

  async function mutate(action: () => Promise<unknown>, message: string) {
    setBusy(true); setError(""); setNotice("");
    try { await action(); await load(); setNotice(message); }
    catch (err) { setError((err as { message?: string }).message ?? "The change could not be saved. Reload and retry."); }
    finally { setBusy(false); }
  }

  async function saveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await mutate(() => itineraryApi.update(id, { title: title.trim(), countries: countryInput.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean), startDate }), "Trip details saved.");
  }
  async function addDay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await mutate(() => itineraryApi.addDay(id, { cityId: dayCity.trim(), notes: dayNotes }), "Day added.");
    setDayCity(""); setDayNotes("");
  }
  async function addActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = { name: activityName.trim(), description: activityDescription, ...(activityTime ? { time: activityTime } : {}), ...(activityCost !== "" ? { cost: Number(activityCost), costCurrency: activityCurrency.trim().toUpperCase() } : {}) };
    await mutate(() => itineraryApi.addActivity(id, activityDay, input), "Activity added.");
    setActivityName(""); setActivityDescription(""); setActivityTime(""); setActivityCost(""); setActivityCurrency("");
  }
  async function addBudget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await mutate(() => itineraryApi.addBudget(id, budgetDay, { category: budgetCategory, amount: Number(budgetAmount), currency: budgetCurrency.trim().toUpperCase() }), "Budget item added.");
    setBudgetAmount("");
  }
  async function addTransport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await mutate(() => itineraryApi.addTransport(id, { mode: transportMode.trim(), fromCityId: transportFrom.trim(), toCityId: transportTo.trim(), dayId: transportDay, amount: Number(transportAmount), currency: transportCurrency.trim().toUpperCase() }), "Transport cost added.");
    setTransportMode(""); setTransportFrom(""); setTransportTo(""); setTransportAmount(""); setTransportCurrency("");
  }
  async function convertBudget() {
    setBusy(true); setError(""); setNotice("");
    try { setConverted(await itineraryApi.convertedBudget(id)); }
    catch (err) { setError((err as { message?: string }).message ?? "Currency conversion is unavailable. Original source amounts are unchanged."); }
    finally { setBusy(false); }
  }

  if (loading && !trip) return <div className="min-h-screen bg-surface-muted"><SiteHeader /><main className="py-12"><Container><p role="status">Loading itinerary…</p></Container></main></div>;
  if (!trip) return <div className="min-h-screen bg-surface-muted"><SiteHeader /><main className="py-12"><Container><div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-5 text-red-800">{error || "Itinerary not found."}</div><Link className="mt-4 inline-block text-brand underline" href="/itineraries">Back to my itineraries</Link><Button className="ml-4" variant="outline" onClick={() => void load()}>Retry</Button></Container></main></div>;

  const fmt = (value: string) => new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value));

  return <div className="min-h-screen bg-surface-muted"><SiteHeader /><main className="py-10 sm:py-14"><Container>
    <div className="mb-5"><Link href="/itineraries" onClick={(event) => { if (hasUnsavedChanges && !window.confirm("You have unsaved changes. Leave this itinerary?")) event.preventDefault(); }} className="text-sm font-medium text-brand hover:underline">← My itineraries</Link></div>
    <PageHeader title={trip.title} eyebrow="Itinerary planner" description={`${trip.countries.map((country) => country.name).join(" · ")} · ${trip.numberOfDays} days · Starts ${new Date(trip.startDate).toLocaleDateString()}`} actions={<span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${trip.visibility === "Public" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{trip.visibility}</span>} />
    {error && <div role="alert" className="mb-4 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">{error}<button className="ml-3 underline" onClick={() => void load()}>Reload</button></div>}
    {notice && <div role="status" className="mb-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>}
    {hasUnsavedChanges && <p role="status" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">You have unsaved changes in this planner. Save or submit the form before leaving.</p>}

    <section className="mb-8 rounded-2xl border border-line bg-surface p-5 shadow-sm">
      <h2 className="text-lg font-semibold">Trip settings</h2>
      <form onSubmit={saveDetails} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Input label="Title" required value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} />
        <Input label="Country codes" required value={countryInput} onChange={(e) => setCountryInput(e.target.value)} hint="ISO alpha-2 codes, e.g. EG, AE" />
        <Input label="Start date" type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        <div className="flex items-end"><Button type="submit" isLoading={busy} className="w-full">Save details</Button></div>
      </form>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <span className="text-sm text-muted">Discovery visibility</span>
        <Button size="sm" variant={trip.visibility === "Private" ? "secondary" : "outline"} disabled={busy || trip.visibility === "Private"} onClick={() => void mutate(() => itineraryApi.update(id, { visibility: "Private" }), "Itinerary is private.")}>Private</Button>
        <Button size="sm" variant={trip.visibility === "Public" ? "secondary" : "outline"} disabled={busy || trip.visibility === "Public"} onClick={() => void mutate(() => itineraryApi.update(id, { visibility: "Public" }), "Itinerary is now public and can appear in discovery.")}>Public</Button>
        <span className="text-xs text-muted">Only public trips appear in public search.</span>
      </div>
    </section>

    <section className="mb-8 rounded-2xl border border-line bg-surface p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Your itinerary</h2><p className="text-sm text-muted">Days are ordered and dated by the server. City IDs must match seeded canonical city_id values.</p></div><span className="text-sm text-muted">{trip.days.length}/60 days</span></div>
      <form onSubmit={addDay} className="mb-6 grid gap-3 rounded-xl bg-surface-muted p-4 sm:grid-cols-[1fr_2fr_auto]">
        <Input label="Canonical city ID" required value={dayCity} onChange={(e) => setDayCity(e.target.value)} placeholder="e.g. cairo" />
        <Input label="Day notes" value={dayNotes} onChange={(e) => setDayNotes(e.target.value)} placeholder="Plans, reminders…" />
        <div className="flex items-end"><Button type="submit" disabled={busy || trip.days.length >= 60}>Add day</Button></div>
      </form>
      {!trip.days.length ? <p className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-muted">No days yet. Add your first destination day above.</p> :
        <div className="space-y-4">{trip.days.map((day, index) => <article key={day._id} className="rounded-xl border border-line p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><div className="text-xs font-semibold uppercase tracking-wide text-brand">Day {day.dayNumber} · {new Date(day.date).toLocaleDateString()}</div><h3 className="mt-1 text-lg font-semibold">{day.city.name}, {day.city.country_code}</h3>{day.notes && <p className="mt-1 text-sm text-muted">{day.notes}</p>}<Button size="sm" variant="outline" className="mt-2" disabled={busy} onClick={() => { const cityId = window.prompt("Canonical city ID", day.cityId); if (cityId === null) return; const notes = window.prompt("Day notes", day.notes); if (notes === null) return; void mutate(() => itineraryApi.updateDay(id, day._id, { cityId: cityId.trim(), notes }), "Day details saved."); }}>Edit day details</Button></div>
            <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy || index === 0} onClick={() => void mutate(() => itineraryApi.reorderDay(id, day._id, day.dayNumber - 1), "Day moved earlier.")}>↑ Move</Button><Button size="sm" variant="outline" disabled={busy || index === trip.days.length - 1} onClick={() => void mutate(() => itineraryApi.reorderDay(id, day._id, day.dayNumber + 1), "Day moved later.")}>↓ Move</Button><Button size="sm" variant="danger" disabled={busy} onClick={() => { if (window.confirm(`Delete day ${day.dayNumber} and its activities and budget items?`)) void mutate(() => itineraryApi.deleteDay(id, day._id), "Day deleted."); }}>Delete day</Button></div>
          </div>
          <div className="mt-4 border-t border-line pt-4">
            <h4 className="font-semibold">Activities</h4>
            {!day.activities.length ? <p className="mt-1 text-sm text-muted">No activities added.</p> : <ul className="mt-2 divide-y divide-line">{day.activities.map((activity: Activity, activityIndex: number) => <li key={activity._id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span><strong>{activity.time ? `${activity.time} · ` : ""}{activity.name}</strong>{activity.description && <span className="ml-2 text-muted">{activity.description}</span>}{activity.cost != null && <span className="ml-2 text-muted">{activity.cost.toFixed(2)} {activity.costCurrency ?? "currency unavailable"}</span>}</span><span className="flex gap-2"><Button size="sm" variant="outline" disabled={busy || activityIndex === 0} aria-label={`Move ${activity.name} earlier`} onClick={() => void mutate(() => itineraryApi.reorderActivity(id, day._id, activity._id, activityIndex), "Activity moved earlier.")}>↑</Button><Button size="sm" variant="outline" disabled={busy || activityIndex === day.activities.length - 1} aria-label={`Move ${activity.name} later`} onClick={() => void mutate(() => itineraryApi.reorderActivity(id, day._id, activity._id, activityIndex + 2), "Activity moved later.")}>↓</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => { const name = window.prompt("Activity name", activity.name); if (name === null) return; const description = window.prompt("Description", activity.description); if (description === null) return; const time = window.prompt("Local time (HH:mm), leave blank to clear", activity.time ?? ""); if (time === null) return; const cost = window.prompt("Cost (leave blank to clear)", activity.cost == null ? "" : String(activity.cost)); if (cost === null) return; const currency = cost.trim() ? window.prompt("Currency code", activity.costCurrency ?? "") : ""; if (currency === null) return; void mutate(() => itineraryApi.updateActivity(activity._id, { name: name.trim(), description, time: time.trim() || null, cost: cost.trim() ? Number(cost) : null, costCurrency: cost.trim() ? currency.trim().toUpperCase() : null }), "Activity updated."); }}>Edit</Button><Button size="sm" variant="danger" disabled={busy} onClick={() => void mutate(() => itineraryApi.removeActivity(activity._id), "Activity removed.")}>Remove</Button></span></li>)}</ul>}
            <form onSubmit={addActivity} className="mt-3 grid gap-3 rounded-lg bg-surface-muted p-3 sm:grid-cols-2 lg:grid-cols-4">
              <Input label="Activity name" required value={activityDay === day._id ? activityName : ""} onFocus={() => setActivityDay(day._id)} onChange={(e) => { setActivityDay(day._id); setActivityName(e.target.value); }} placeholder="Visit the museum" />
              <Input label="Description" value={activityDay === day._id ? activityDescription : ""} onChange={(e) => { setActivityDay(day._id); setActivityDescription(e.target.value); }} />
              <Input label="Local time" type="time" value={activityDay === day._id ? activityTime : ""} onChange={(e) => { setActivityDay(day._id); setActivityTime(e.target.value); }} />
              <div className="grid grid-cols-2 gap-2"><Input label="Cost" type="number" min="0" step="0.01" value={activityDay === day._id ? activityCost : ""} onChange={(e) => { setActivityDay(day._id); setActivityCost(e.target.value); }} /><Input label="Currency" value={activityDay === day._id ? activityCurrency : ""} onChange={(e) => { setActivityDay(day._id); setActivityCurrency(e.target.value); }} placeholder="EGP" /></div>
              <div className="sm:col-span-2 lg:col-span-4"><Button size="sm" type="submit" disabled={busy || activityDay !== day._id || !activityName.trim() || (activityCost !== "" && !activityCurrency.trim())}>Add activity to day {day.dayNumber}</Button></div>
            </form>
          </div>
          <div className="mt-4 border-t border-line pt-4"><h4 className="font-semibold">Day budget items</h4>{day.budgetEntries.length ? <ul className="mt-2 space-y-2">{day.budgetEntries.map((entry) => <li key={entry._id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-muted p-3 text-sm"><span><strong>{entry.category}</strong> · {entry.amount.toFixed(2)} {entry.currency}</span><span className="flex gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={() => { const amount = window.prompt("Amount", String(entry.amount)); if (amount === null) return; const currency = window.prompt("Currency code", entry.currency); if (currency === null) return; void mutate(() => itineraryApi.updateBudget(entry._id, { amount: Number(amount), currency: currency.trim().toUpperCase() }), "Budget item updated."); }}>Edit</Button><Button size="sm" variant="danger" disabled={busy} onClick={() => void mutate(() => itineraryApi.removeBudget(entry._id), "Budget item removed.")}>Remove</Button></span></li>)}</ul> : <p className="mt-1 text-sm text-muted">No manual budget items for this day.</p>}</div>
        </article>)}</div>}
    </section>

    <div className="grid gap-8 lg:grid-cols-2">
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
        <h2 className="text-xl font-semibold">Budget & spending</h2><p className="mt-1 text-sm text-muted">Original source currencies are preserved. Totals are grouped by currency; mixed currencies are never added together.</p>
<form onSubmit={addBudget} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">Day<select required value={budgetDay} onChange={(e) => setBudgetDay(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3">{trip.days.map((day) => <option key={day._id} value={day._id}>Day {day.dayNumber} · {day.city.name}</option>)}</select></label>
          <label className="text-sm font-medium">Category<select value={budgetCategory} onChange={(e) => setBudgetCategory(e.target.value as BudgetEntry["category"])} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3">{categories.map((category) => <option key={category}>{category}</option>)}</select></label>
          <Input label="Amount" type="number" min="0" step="0.01" required value={budgetAmount} onChange={(e) => setBudgetAmount(e.target.value)} />
          <Input label="Currency code" required value={budgetCurrency} onChange={(e) => setBudgetCurrency(e.target.value)} placeholder="EGP" />
          <div className="sm:col-span-2"><Button type="submit" disabled={busy || !budgetDay}>Add budget item</Button></div>
        </form>
        {budget && <div className="mt-5 space-y-3"><h3 className="font-semibold">Saved totals by currency</h3>{budget.byCurrency.map((entry) => <div key={entry.currency} className="rounded-lg bg-surface-muted p-3"><div className="flex justify-between font-semibold"><span>{entry.currency}</span><span>{fmt(entry.total)} {entry.currency}</span></div><div className="mt-2 grid grid-cols-2 gap-1 text-xs text-muted">{Object.entries(entry.categories).map(([category, value]) => <span key={category}>{category}: {fmt(value)}</span>)}<span>Intercity transport: {fmt(entry.intercityTransport)}</span></div></div>)}{budget.unresolvedCosts.length > 0 && <p className="text-xs text-amber-700">{budget.unresolvedCosts.length} legacy activity cost(s) have no currency and are excluded from converted totals.</p>}<div className="mt-4 border-t border-line pt-3"><h4 className="text-sm font-semibold">Per-day totals</h4>{budget.days.map((dayTotal) => <div key={dayTotal.dayId} className="mt-2 rounded-lg border border-line p-3"><div className="flex justify-between text-sm font-medium"><span>Day {dayTotal.dayNumber}</span><span className={dayTotal.status === "incomplete" ? "text-amber-700" : "text-muted"}>{dayTotal.status}</span></div>{dayTotal.byCurrency.map((total) => <div key={total.currency} className="mt-1 flex justify-between text-sm"><span>{total.currency}</span><strong>{fmt(total.total)} {total.currency}</strong></div>)}{dayTotal.unresolvedCosts.length > 0 && <p className="mt-1 text-xs text-amber-700">{dayTotal.unresolvedCosts.length} unresolved activity cost(s)</p>}</div>)}</div></div>}
        <div className="mt-5 border-t border-line pt-4"><Button variant="outline" onClick={() => void convertBudget()} disabled={busy || !trip.days.length}>Convert to profile currency</Button>
          {converted && <div className="mt-3 rounded-lg border border-line p-3"><div className="font-semibold">Converted total: {converted.conversion.total} {converted.conversion.targetCurrency}</div><p className="mt-1 text-xs text-muted">Rate date: {converted.conversion.rateDate ?? "Not applicable"} · {converted.conversion.cached ? "Cached snapshot" : "Fresh snapshot"}{converted.conversion.stale ? " · Stale fallback" : ""}</p><p className="mt-1 text-xs text-muted">Provider: {converted.conversion.provider ?? "Not required"} · Snapshot fetched: {converted.conversion.fetchedAt ? new Date(converted.conversion.fetchedAt).toLocaleString() : "Not available"}</p><p className="mt-1 text-xs text-muted">Rounding: {converted.conversion.rounding}</p>{converted.conversion.fallbackReason && <p className="mt-1 text-xs text-amber-700">Rate fallback: {converted.conversion.fallbackReason}</p>{converted.conversion.appliedRates.map((rate) => <p key={rate.sourceCurrency} className="mt-1 text-xs text-muted">1 {rate.sourceCurrency} → {rate.targetCurrency}: {rate.numerator}/{rate.denominator} ({rate.kind})</p>)}{converted.conversion.days.map((day) => <p key={day.dayId} className="mt-1 text-xs text-muted">Day {day.dayNumber}: {day.total} {converted.conversion.targetCurrency} ({day.status})</p>)}{converted.conversion.status === "incomplete" && <p className="mt-1 text-xs text-amber-700">Some costs remain unresolved.</p>}</div>}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
        <h2 className="text-xl font-semibold">Transportation</h2><p className="mt-1 text-sm text-muted">Record intercity transport costs against a day. Amounts stay in their original currency.</p>
        <form onSubmit={addTransport} className="mt-4 grid gap-3 sm:grid-cols-2">
          <Input label="Mode" required value={transportMode} onChange={(e) => setTransportMode(e.target.value)} placeholder="Train, bus, flight…" />
          <label className="text-sm font-medium">Associated day<select required value={transportDay} onChange={(e) => setTransportDay(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3">{trip.days.map((day) => <option key={day._id} value={day._id}>Day {day.dayNumber}</option>)}</select></label>
          <Input label="From city ID" required value={transportFrom} onChange={(e) => setTransportFrom(e.target.value)} />
          <Input label="To city ID" required value={transportTo} onChange={(e) => setTransportTo(e.target.value)} />
          <Input label="Amount" required type="number" min="0" step="0.01" value={transportAmount} onChange={(e) => setTransportAmount(e.target.value)} />
          <Input label="Currency" required value={transportCurrency} onChange={(e) => setTransportCurrency(e.target.value)} placeholder="EGP" />
          <div className="sm:col-span-2"><Button type="submit" disabled={busy || !trip.days.length}>Add transport cost</Button></div>
        </form>
        <div className="mt-5 space-y-2">{trip.transportCosts.map((cost) => <div key={cost._id} className="flex items-center justify-between gap-2 rounded-lg bg-surface-muted p-3 text-sm"><span><strong>{cost.mode}</strong> · {cost.fromCityId} → {cost.toCityId}<span className="block text-xs text-muted">{cost.amount.toFixed(2)} {cost.currency}</span></span><span className="flex gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={() => { const mode = window.prompt("Transport mode", cost.mode); if (mode === null) return; const fromCityId = window.prompt("Origin city ID", cost.fromCityId); if (fromCityId === null) return; const toCityId = window.prompt("Destination city ID", cost.toCityId); if (toCityId === null) return; const amount = window.prompt("Amount", String(cost.amount)); if (amount === null) return; const currency = window.prompt("Currency code", cost.currency); if (currency === null) return; void mutate(() => itineraryApi.updateTransport(cost._id, { mode: mode.trim(), fromCityId: fromCityId.trim(), toCityId: toCityId.trim(), amount: Number(amount), currency: currency.trim().toUpperCase() }), "Transport cost updated."); }}>Edit</Button><Button size="sm" variant="danger" disabled={busy} onClick={() => void mutate(() => itineraryApi.removeTransport(cost._id), "Transport cost removed.")}>Remove</Button></span></div>)}{!trip.transportCosts.length && <p className="text-sm text-muted">No transport entries.</p>}</div>
      </section>
    </div>

    <div className="mt-8 flex flex-wrap justify-between gap-3"><Link href="/itineraries/discover" onClick={(event) => { if (hasUnsavedChanges && !window.confirm("You have unsaved changes. Leave this itinerary?")) event.preventDefault(); }} className="text-sm font-semibold text-brand hover:underline">Browse public itineraries →</Link><Button variant="outline" onClick={() => void load()} isLoading={loading}>Reload saved data</Button></div>
  </Container></main></div>;
}
