'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Container } from '../../components/layout/container';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Spinner } from '../../components/ui/spinner';
import { ProtectedRoute } from '../../components/auth/protected-route';
import { listFavourites, removeFavourite, type FavouriteItem } from '../../lib/api/favourites';

export function FavouritesView() {
  return <ProtectedRoute><FavouritesContent /></ProtectedRoute>;
}

function FavouritesContent() {
  const [items, setItems] = useState<FavouriteItem[] | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    listFavourites().then((result) => { if (active) setItems(result.items); }).catch(() => { if (active) setError('Your saved places could not be loaded. Try again.'); });
    return () => { active = false; };
  }, [retry]);

  async function remove(item: FavouriteItem) {
    try {
      await removeFavourite(item.type, item.itemId);
      setItems((current) => current?.filter((entry) => entry.id !== item.id) ?? []);
    } catch { setError('This item could not be removed. Refresh and try again.'); }
  }

  return <Container className="space-y-6 py-10"><header><h1 className="font-display text-4xl font-bold">Your favourites</h1><p className="mt-2 text-muted">Hotels and shared itineraries you have saved.</p></header>
    {error && <FeedbackMessage tone="error" title="Favourites unavailable" action={<Button variant="outline" onClick={() => { setError(''); setItems(null); setRetry((value) => value + 1); }}>Try again</Button>}>{error}</FeedbackMessage>}
    {!items && !error && <Spinner label="Loading favourites…" />}
    {items?.length === 0 && <EmptyState title="No favourites yet" description="Save a hotel or public itinerary and it will appear here." />}
    {items && items.length > 0 && <div className="grid gap-4 md:grid-cols-2">{items.map((entry) => {
      const hotel = entry.type === 'hotel' ? entry.item : null;
      const itinerary = entry.type === 'itinerary' ? entry.item : null;
      const title = hotel ? hotel.name : itinerary?.title ?? 'Saved itinerary';
      const href = hotel ? `/hotels/${entry.itemId}` : `/itineraries/explore/${entry.itemId}`;
      const summary = hotel ? `${hotel.city.name}, ${hotel.country.name}` : itinerary ? `${itinerary.numberOfDays} days · ${itinerary.countries.map((country) => country.name).join(', ')}` : '';
      return <Card key={entry.id} title={title} subtitle={summary} className="grid gap-4"><span className="text-xs font-semibold uppercase tracking-wide text-muted">{entry.type}</span><div className="flex flex-wrap gap-3"><Link className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4" href={href}>View details</Link><Button variant="outline" size="sm" onClick={() => void remove(entry)}>Remove</Button></div></Card>;
    })}</div>}
  </Container>;
}
