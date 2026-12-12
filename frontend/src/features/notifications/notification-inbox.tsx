'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Spinner } from '../../components/ui/spinner';
import { PaginationControls } from '../blog/pagination-controls';
import { getUnreadNotificationCount, listNotifications, markNotificationAsRead } from '../../lib/api/notifications';
import type { AppNotification } from '../../lib/api/notifications';
import type { ApiError } from '../../types/api';

const errorMessage = (error: unknown) => {
  const message = (error as Partial<ApiError>)?.message;
  return Array.isArray(message) ? message.join(' ') : message || 'We couldn’t load your notifications. Try again.';
};

const NOTIFICATIONS_PER_PAGE = 10;

function announceNotificationsChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('wayora:notifications-updated'));
}

export function NotificationInbox() {
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [failure, setFailure] = useState('');
  const [markFailure, setMarkFailure] = useState('');
  const [busyId, setBusyId] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(1);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const [notifications, unread] = await Promise.all([listNotifications(), getUnreadNotificationCount()]);
      if (signal?.aborted) return;
      setItems(notifications);
      setUnreadCount(unread.count);
    } catch (error) {
      if (!signal?.aborted) setFailure(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    // Loading data is the external synchronization for this screen; state updates happen after the API promises settle.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(controller.signal);
    return () => controller.abort();
  }, [attempt, load]);

  async function markRead(item: AppNotification) {
    if (busyId || item.readAt) return;
    setBusyId(item.id);
    setMarkFailure('');
    try {
      const updated = await markNotificationAsRead(item.id);
      setItems((current) => current?.map((notification) => notification.id === updated.id ? updated : notification) ?? current);
      setUnreadCount((count) => Math.max(0, count - 1));
      announceNotificationsChanged();
    } catch (error) {
      setMarkFailure(errorMessage(error));
    } finally {
      setBusyId('');
    }
  }

  const totalPages = Math.max(1, Math.ceil((items?.length ?? 0) / NOTIFICATIONS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const visibleItems = items?.slice((currentPage - 1) * NOTIFICATIONS_PER_PAGE, currentPage * NOTIFICATIONS_PER_PAGE);

  return <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-10 sm:px-6">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-sm font-semibold uppercase tracking-wide text-brand">Your updates</p><h1 className="mt-1 font-display text-3xl font-bold text-foreground">Notifications</h1></div>
      <p className="text-sm text-muted" aria-live="polite">{unreadCount} unread</p>
    </header>
    {failure && <FeedbackMessage tone="error" title="Notifications unavailable">{failure}</FeedbackMessage>}
    {markFailure && <FeedbackMessage tone="error" title="Couldn’t update notification">{markFailure}</FeedbackMessage>}
    {!items && !failure && <div className="grid min-h-48 place-items-center"><Spinner label="Loading notifications…" /></div>}
    {failure && <Button variant="outline" onClick={() => { setFailure(''); setItems(null); setAttempt((value) => value + 1); }}>Try again</Button>}
    {items && items.length === 0 && <EmptyState title="You’re all caught up" description="Booking, flight, refund, and account updates will appear here." />}
    {items && items.length > 0 && <>
    <ul className="space-y-3" aria-label="Notification list">
      {visibleItems?.map((item) => <li key={item.id}>
        <Card className={`space-y-3 ${item.readAt ? '' : 'border-l-4 border-l-brand'}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold text-foreground">{item.title}</h2>
              <p className="mt-1 whitespace-pre-line text-sm text-muted">{item.message}</p>
              <p className="mt-2 text-xs text-muted">{item.createdAt ? formatNotificationDate(item.createdAt) : categoryLabel(item.category)}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${item.readAt ? 'bg-surface-muted text-muted' : 'bg-brand/10 text-brand'}`}>{item.readAt ? 'Read' : 'Unread'}</span>
          </div>
          {!item.readAt && <Button variant="outline" size="sm" isLoading={busyId === item.id} disabled={!!busyId} onClick={() => void markRead(item)}>Mark as read</Button>}
        </Card>
      </li>)}
    </ul>
    <PaginationControls page={currentPage} totalPages={totalPages} total={items.length} itemLabel="notifications" onPageChange={setPage} />
    </>}
  </div>;
}

function categoryLabel(category: AppNotification['category']) {
  return `${category.charAt(0).toUpperCase()}${category.slice(1)} update`;
}

function formatNotificationDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Recent update' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
