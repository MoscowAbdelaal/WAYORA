"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { PageHeader } from "../../components/layout/page-header";
import { Container } from "../../components/layout/container";
import { SiteHeader } from "../../components/layout/site-header";
import { itineraryApi, type Itinerary, type PageResult } from "../../lib/api/itineraries";

export default function ItinerariesPage() {
  const router = useRouter();
  const [result, setResult] = useState<PageResult<Itinerary> | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [countries, setCountries] = useState("");
  const [startDate, setStartDate] = useState("");

  const load = useCallback(async () => {
    try {
      setResult(await itineraryApi.list(page, 10));
    } catch (err) {
      setError((err as { message?: string }).message ?? "Could not load your itineraries.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function createItinerary(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setError("");
    setNotice("");
    try {
      const created = await itineraryApi.create({
        title: title.trim(),
        countries: countries.split(",").map((code) => code.trim().toUpperCase()).filter(Boolean),
        startDate,
      });
      router.push(`/itineraries/${encodeURIComponent(created._id)}`);
    } catch (err) {
      setError((err as { message?: string }).message ?? "Could not create itinerary.");
      setCreating(false);
    }
  }

  async function deleteItinerary(itinerary: Itinerary) {
    if (!window.confirm(`Delete “${itinerary.title}”? This cannot be undone.`)) return;
    setError("");
    setNotice("");
    try {
      await itineraryApi.remove(itinerary._id);
      setNotice("Itinerary deleted.");
      await load();
    } catch (err) {
      setError((err as { message?: string }).message ?? "Could not delete itinerary.");
    }
  }

  return (
    <div className="min-h-screen bg-surface-muted">
      <SiteHeader />
      <main className="py-10 sm:py-14">
        <Container>
          <PageHeader title="My itineraries" eyebrow="Your trips" description="Create, organize and manage private travel plans. Your saved itinerary is the source of truth for its days, activities and costs."
            actions={<Link href="/itineraries/discover" className="inline-flex min-h-10 items-center rounded-lg border border-line px-4 text-sm font-semibold hover:bg-surface">Discover public trips</Link>} />
          {error && <div role="alert" className="mb-5 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
          {notice && <div role="status" className="mb-5 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>}

          <section className="mb-8 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-7" aria-labelledby="create-heading">
            <h2 id="create-heading" className="text-lg font-semibold">Start a new trip</h2>
            <p className="mt-1 text-sm text-muted">New itineraries are private by default. Use two-letter ISO country codes, separated by commas.</p>
            <form onSubmit={createItinerary} className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Input label="Trip title" required maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Summer in Egypt" />
              <Input label="Country codes" required value={countries} onChange={(event) => setCountries(event.target.value)} placeholder="EG, AE" />
              <Input label="Start date" type="date" required value={startDate} onChange={(event) => setStartDate(event.target.value)} />
              <div className="flex items-end"><Button type="submit" isLoading={creating} className="w-full">Create itinerary</Button></div>
            </form>
          </section>

          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">Saved trips</h2>
            <Button variant="outline" size="sm" onClick={() => void load()} isLoading={loading}>Refresh</Button>
          </div>
          {loading ? <div className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-muted" role="status">Loading your itineraries…</div>
            : !result?.items.length ? <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center">
              <h3 className="font-semibold">No itineraries yet</h3><p className="mt-1 text-sm text-muted">Create your first trip above to start planning days and activities.</p>
            </div> : <>
              <div className="grid gap-4 md:grid-cols-2">
                {result.items.map((trip) => <article key={trip._id} className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div><h3 className="text-lg font-semibold">{trip.title}</h3><p className="mt-1 text-sm text-muted">{trip.countries.map((country) => country.name).join(" · ")}</p></div>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${trip.visibility === "Public" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{trip.visibility}</span>
                  </div>
                  <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted"><span>{trip.numberOfDays} days</span><span>Starts {new Date(trip.startDate).toLocaleDateString()}</span><span>Updated {new Date(trip.updatedAt).toLocaleDateString()}</span></div>
                  <div className="mt-5 flex items-center justify-between border-t border-line pt-4">
                    <Link className="text-sm font-semibold text-brand hover:underline" href={`/itineraries/${encodeURIComponent(trip._id)}`}>Open planner →</Link>
                    <Button size="sm" variant="danger" onClick={() => void deleteItinerary(trip)}>Delete</Button>
                  </div>
                </article>)}
              </div>
              <div className="mt-6 flex items-center justify-between text-sm"><span className="text-muted">Page {result.page} of {Math.max(1, result.totalPages)} · {result.total} trips</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={page >= result.totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button></div></div>
            </>}
        </Container>
      </main>
    </div>
  );
}
