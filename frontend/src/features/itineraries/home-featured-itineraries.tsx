'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { searchPublicItineraries } from '../../lib/api/itineraries';
import type { Itinerary } from '../../types/itineraries';
import { Button } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Skeleton } from '../../components/ui/skeleton';

export function HomeFeaturedItineraries() {
  const router = useRouter();
  const [items, setItems] = useState<Itinerary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    searchPublicItineraries({ page: 1, limit: 3 }).then((result) => {
      if (active) setItems(result.items);
    }).catch((cause: unknown) => {
      const message = (cause as { message?: string | string[] })?.message;
      if (active) setError(Array.isArray(message) ? message.join(' ') : message || 'Public trip ideas could not be loaded.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  if (loading) return <ul aria-label="Loading public itineraries" className="grid gap-3 sm:grid-cols-3">{[1, 2, 3].map((item) => <li key={item} className="rounded-card border border-line bg-surface p-5"><Skeleton className="h-3 w-24" /><Skeleton className="mt-5 h-7 w-4/5" /><Skeleton className="mt-3 h-4 w-1/2" /></li>)}</ul>;
  if (error) return <FeedbackMessage tone="error" title="Public itineraries are unavailable" action={<Button variant="outline" onClick={() => { setLoading(true); setError(''); setAttempt((value) => value + 1); }}>Try again</Button>}>{error}</FeedbackMessage>;
  if (items.length === 0) return <EmptyState title="No public itineraries yet" description="When a traveler shares a trip, it will appear here. You can browse the explore page or make a private plan of your own." actionText="Explore itineraries" onAction={() => router.push('/itineraries/explore')} />;

  return <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{items.map((item) => <li key={item._id} className="group rounded-card border border-line bg-surface p-5 transition-colors hover:bg-surface-muted motion-reduce:transition-none"><p className="text-xs font-bold uppercase tracking-[0.14em] text-brand">{item.countries.map((country) => country.name).join(' · ')}</p><h3 className="mt-4 font-display text-xl font-bold leading-snug"><Link href={`/itineraries/explore/${encodeURIComponent(item._id)}`} className="rounded underline-offset-4 group-hover:underline">{item.title}<span className="sr-only"> — public itinerary</span></Link></h3><div aria-hidden="true" className="my-4 flex items-center gap-2 text-brand"><span className="size-2 rounded-full bg-current" /><span className="h-px flex-1 border-t border-dashed border-current/50" /></div><p className="text-sm text-muted">{item.numberOfDays} {item.numberOfDays === 1 ? 'day' : 'days'}{item.author?.name ? ` · shared by ${item.author.name}` : ''}</p><Link href={`/itineraries/explore/${encodeURIComponent(item._id)}`} className="mt-4 inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline">View this itinerary <span className="sr-only">: {item.title}</span></Link></li>)}</ul>;
}
