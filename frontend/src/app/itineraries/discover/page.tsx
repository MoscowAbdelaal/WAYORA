"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { PageHeader } from "../../../components/layout/page-header";
import { Container } from "../../../components/layout/container";
import { SiteHeader } from "../../../components/layout/site-header";
import { itineraryApi, type PublicItinerary, type PageResult } from "../../../lib/api/itineraries";

export default function DiscoverItinerariesPage() {
  const router = useRouter();
  const [result, setResult] = useState<PageResult<PublicItinerary> | null>(null);
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState("");
  const [country, setCountry] = useState("");
  const [cityId, setCityId] = useState("");
  const [minDuration, setMinDuration] = useState("");
  const [maxDuration, setMaxDuration] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cloning, setCloning] = useState("");

  const search = useCallback(async () => {
    try {
      setResult(await itineraryApi.publicSearch({ page, limit: 10, keyword: keyword.trim() || undefined, country: country.trim().toUpperCase() || undefined, cityId: cityId.trim() || undefined, minDuration: minDuration === "" ? undefined : Number(minDuration), maxDuration: maxDuration === "" ? undefined : Number(maxDuration) }));
    } catch (err) { setError((err as { message?: string }).message ?? "Public search failed."); }
    finally { setLoading(false); }
  }, [page, keyword, country, cityId, minDuration, maxDuration]);

  useEffect(() => { void Promise.resolve().then(search); }, [search]);

  async function clone(id: string) {
    setCloning(id); setError("");
    try {
      const copy = await itineraryApi.clone(id);
      router.push(`/itineraries/${encodeURIComponent(copy._id)}`);
    } catch (err) { setError((err as { message?: string }).message ?? "Could not clone this itinerary. Sign in and try again."); setCloning(""); }
  }

  return <div className="min-h-screen bg-surface-muted"><SiteHeader /><main className="py-10 sm:py-14"><Container>
    <PageHeader title="Discover itineraries" eyebrow="Community trips" description="Explore itineraries their owners chose to make public. Open a trip to inspect its days and costs, or clone it into your own private workspace." actions={<Link href="/itineraries" className="text-sm font-semibold text-brand hover:underline">My itineraries →</Link>} />
    {error && <div role="alert" className="mb-4 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
    <form onSubmit={(e) => { e.preventDefault(); setPage(1); void search(); }} className="mb-6 grid gap-3 rounded-2xl border border-line bg-surface p-5 sm:grid-cols-2 lg:grid-cols-5">
      <Input label="Keyword" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Title, country or city" />
      <Input label="Country code" value={country} onChange={(e) => setCountry(e.target.value)} placeholder="EG" />
      <Input label="Canonical city ID" value={cityId} onChange={(e) => setCityId(e.target.value)} />
      <Input label="Minimum days" type="number" min="0" max="60" value={minDuration} onChange={(e) => setMinDuration(e.target.value)} />
      <Input label="Maximum days" type="number" min="0" max="60" value={maxDuration} onChange={(e) => setMaxDuration(e.target.value)} />
      <div className="sm:col-span-2 lg:col-span-5"><Button type="submit" isLoading={loading}>Search public trips</Button> <Button type="button" variant="outline" className="ml-2" onClick={() => { setKeyword(""); setCountry(""); setCityId(""); setMinDuration(""); setMaxDuration(""); setPage(1); }}>Clear filters</Button></div>
    </form>
    {loading ? <div role="status" className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-muted">Searching public itineraries…</div>
      : !result?.items.length ? <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center"><h2 className="font-semibold">No public trips found</h2><p className="mt-1 text-sm text-muted">Try a different keyword or remove some filters.</p></div>
      : <><div className="grid gap-4 md:grid-cols-2">{result.items.map((trip) => <article key={trip._id} className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">{trip.title}</h2><p className="mt-1 text-sm text-muted">By {trip.author.name}</p></div><span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">Public</span></div>
        <p className="mt-4 text-sm text-muted">{trip.countries.map((c) => c.name).join(" · ")}</p><div className="mt-2 text-sm text-muted">{trip.numberOfDays} days · Starts {new Date(trip.startDate).toLocaleDateString()}</div>
        <div className="mt-5 flex items-center justify-between border-t border-line pt-4"><Link href={`/itineraries/discover/${encodeURIComponent(trip._id)}`} className="text-sm font-semibold text-brand hover:underline">View itinerary →</Link><Button size="sm" onClick={() => void clone(trip._id)} isLoading={cloning === trip._id}>Clone privately</Button></div>
      </article>)}</div><div className="mt-6 flex items-center justify-between text-sm"><span className="text-muted">{result.total} public itineraries · Page {result.page} of {Math.max(1, result.totalPages)}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={page >= result.totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button></div></div></>}
  </Container></main></div>;
}
