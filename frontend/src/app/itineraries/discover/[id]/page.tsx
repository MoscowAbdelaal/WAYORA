"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Button } from "../../../../components/ui/button";
import { PageHeader } from "../../../../components/layout/page-header";
import { Container } from "../../../../components/layout/container";
import { SiteHeader } from "../../../../components/layout/site-header";
import { itineraryApi, type PublicItinerary } from "../../../../lib/api/itineraries";

export default function PublicItineraryDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [trip, setTrip] = useState<PublicItinerary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cloning, setCloning] = useState(false);
  const load = useCallback(async () => {
    try { setTrip(await itineraryApi.publicDetail(id)); }
    catch (err) { setError((err as { message?: string }).message ?? "This itinerary is unavailable."); }
    finally { setLoading(false); }
  }, [id]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  async function clone() {
    setCloning(true); setError("");
    try { const copy = await itineraryApi.clone(id); router.push(`/itineraries/${encodeURIComponent(copy._id)}`); }
    catch (err) { setError((err as { message?: string }).message ?? "Could not clone itinerary. Sign in and retry."); setCloning(false); }
  }
  return <div className="min-h-screen bg-surface-muted"><SiteHeader /><main className="py-10 sm:py-14"><Container>
    <Link href="/itineraries/discover" className="text-sm font-medium text-brand hover:underline">← Public itineraries</Link>
    {loading ? <p role="status" className="mt-6">Loading public itinerary…</p> : !trip ? <div role="alert" className="mt-6 rounded-xl border border-red-300 bg-red-50 p-5 text-red-800">{error}<Button className="ml-3" variant="outline" onClick={() => void load()}>Retry</Button></div> : <>
      <PageHeader title={trip.title} eyebrow={`Public trip by ${trip.author.name}`} description={`${trip.countries.map((c) => c.name).join(" · ")} · ${trip.numberOfDays} days · Starts ${new Date(trip.startDate).toLocaleDateString()}`} actions={<Button onClick={() => void clone()} isLoading={cloning}>Clone to my private trips</Button>} />
      {error && <div role="alert" className="mb-4 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
      <div className="space-y-4">{trip.days.map((day) => <article key={day._id} className="rounded-2xl border border-line bg-surface p-5"><div className="text-xs font-semibold uppercase tracking-wide text-brand">Day {day.dayNumber} · {new Date(day.date).toLocaleDateString()}</div><h2 className="mt-1 text-lg font-semibold">{day.city.name}, {day.city.country_code}</h2>{day.notes && <p className="mt-1 text-sm text-muted">{day.notes}</p>}<ul className="mt-4 divide-y divide-line">{day.activities.map((activity) => <li key={activity._id} className="py-2 text-sm"><strong>{activity.time ? `${activity.time} · ` : ""}{activity.name}</strong>{activity.description && <p className="text-muted">{activity.description}</p>}{activity.cost != null && <p className="text-muted">{activity.cost.toFixed(2)} {activity.costCurrency ?? "currency unavailable"}</p>}</li>)}</ul></article>)}</div>
      {trip.budget && <section className="mt-8 rounded-2xl border border-line bg-surface p-5"><h2 className="text-xl font-semibold">Budget by original currency</h2>{trip.budget.byCurrency.map((entry) => <div key={entry.currency} className="mt-3 flex justify-between rounded-lg bg-surface-muted p-3"><span>{entry.currency}</span><strong>{entry.total} {entry.currency}</strong></div>)}</section>}
    </>}
  </Container></main></div>;
}
