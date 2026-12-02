'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Skeleton } from '../../components/ui/skeleton';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { ItineraryAccess } from './itinerary-access';
import { listItineraries } from '../../lib/api/itineraries';
import type { Itinerary } from '../../types/itineraries';

export function ItineraryListView() {
  const router = useRouter();
  const [items, setItems] = useState<Itinerary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading represents this page request.
    setLoading(true);
    listItineraries(page, 10).then((result) => {
      if (!active) return;
      setItems(result.items);
      setTotalPages(result.totalPages);
      setError('');
    }).catch(() => {
      if (active) setError('Your itineraries could not be loaded. Please retry.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, retry]);

  return <ItineraryAccess><div className="py-10"><Container>
    <PageHeader title="My itineraries" description="Plan and organize your trips, activities, and travel budget." actions={<Button onClick={() => router.push('/itineraries/new')}>Create itinerary</Button>} />
    {loading ? <ul role="status" aria-label="Loading itineraries" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((item) => <li key={item} aria-hidden="true"><Card className="flex h-48 flex-col"><Skeleton className="h-6 w-2/3" /><Skeleton className="mt-5 h-4 w-1/2" /><Skeleton className="mt-3 h-4 w-1/3" /><Skeleton className="mt-auto h-11 w-32" /></Card></li>)}</ul> : error ? <FeedbackMessage tone="error" title="Unable to load itineraries" action={<Button variant="outline" onClick={() => setRetry((value) => value + 1)}>Try again</Button>}>{error}</FeedbackMessage> : items.length === 0 ? <EmptyState title="Your trip plans start here" description="Create a private itinerary, then add destinations, days, activities, and a budget." actionText="Create itinerary" onAction={() => router.push('/itineraries/new')} /> : <>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.map((item) => <li key={item._id}><Card className="h-full"><div className="flex h-full flex-col"><div className="flex items-start justify-between gap-3"><h2 className="text-lg font-semibold">{item.title}</h2><span className="rounded-full bg-zinc-100 px-3 py-1 text-xs dark:bg-zinc-800">{item.visibility}</span></div><p className="mt-3 text-sm text-zinc-600 dark:text-zinc-300">{item.countries.map((country) => country.name).join(', ')}</p><p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{new Date(item.startDate).toLocaleDateString()} · {item.numberOfDays} {item.numberOfDays === 1 ? 'day' : 'days'}</p><Link className="mt-auto inline-flex min-h-11 items-center pt-5 font-medium text-blue-700 underline-offset-4 hover:underline dark:text-blue-300" href={`/itineraries/${encodeURIComponent(item._id)}`}>Open itinerary<span className="sr-only">: {item.title}</span></Link></div></Card></li>)}</ul>
      <nav aria-label="Itinerary pages" className="mt-8 flex items-center justify-between"><Button variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><span aria-live="polite" className="text-sm">Page {page} of {totalPages}</span><Button variant="outline" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button></nav>
    </>}
  </Container></div></ItineraryAccess>;
}
