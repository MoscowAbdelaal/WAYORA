'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '../../components/auth/auth-provider';
import { getUnreadNotificationCount } from '../../lib/api/notifications';

export function NotificationBell() {
  const pathname = usePathname() ?? '/';
  const { user, loading } = useAuth();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const update = () => { void getUnreadNotificationCount().then((result) => { if (active) setCount(result.count); }).catch(() => undefined); };
    update();
    const timer = window.setInterval(update, 60_000);
    window.addEventListener('wayora:notifications-updated', update);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('wayora:notifications-updated', update);
    };
  }, [user]);

  if (loading || !user) return null;
  const active = pathname === '/notifications';
  return <Link href="/notifications" aria-label={count > 0 ? `Notifications, ${count} unread` : 'Notifications'} aria-current={active ? 'page' : undefined} className={`relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-foreground hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${active ? 'bg-brand/10 text-brand' : ''}`}>
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.7"><path strokeLinecap="round" strokeLinejoin="round" d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
    {count > 0 && <span aria-hidden="true" className="absolute right-0 top-0 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">{count > 99 ? '99+' : count}</span>}
  </Link>;
}
