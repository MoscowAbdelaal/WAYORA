'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '../../components/auth/auth-provider';
import { Button } from '../../components/ui/button';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { listFavourites, removeFavourite, saveFavourite } from '../../lib/api/favourites';
import type { FavouriteItem } from '../../lib/api/favourites';

export function FavouriteToggle({ type, itemId, itemName }: { type: FavouriteItem['type']; itemId: string; itemName: string }) {
  const { user } = useAuth();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (user?.role !== 'Registered User') return;
    let active = true;
    listFavourites().then((result) => { if (active) setSaved(result.items.some((item) => item.type === type && item.itemId === itemId)); }).catch(() => undefined);
    return () => { active = false; };
  }, [itemId, type, user?.id, user?.role]);
  if (!user) return <Link className="inline-flex min-h-11 items-center rounded-full border border-line px-4 py-2 text-sm font-semibold text-brand underline underline-offset-4" href={`/login?next=${encodeURIComponent(type === 'hotel' ? `/hotels/${itemId}` : `/itineraries/explore/${itemId}`)}`}>Sign in to save</Link>;
  if (user.role !== 'Registered User') return null;

  async function toggle() {
    setBusy(true); setError('');
    try {
      if (saved) await removeFavourite(type, itemId);
      else await saveFavourite(type, itemId);
      setSaved(!saved);
    } catch {
      setError(`Could not ${saved ? 'remove' : 'save'} this ${type}. Try again.`);
    } finally { setBusy(false); }
  }

  return <div className="grid gap-2"><Button type="button" variant="outline" onClick={() => void toggle()} isLoading={busy} aria-pressed={saved}>{saved ? 'Remove from favourites' : `Save ${itemName} to favourites`}</Button>{error && <FeedbackMessage tone="error" title="Favourites unavailable">{error}</FeedbackMessage>}</div>;
}
