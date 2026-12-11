'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Container } from './container';
import { isNavigationItemActive, navigationForRole } from '../../lib/config/navigation';
import { useAuth } from '../auth/auth-provider';
import { ThemeToggle } from '../theme/theme-toggle';
import { Button } from '../ui/button';
import { NotificationBell } from '../../features/notifications/notification-bell';

export function SiteHeader() {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const [menu, setMenu] = useState({ open: false, pathname });
  const open = menu.open && menu.pathname === pathname;
  const toggleRef = useRef<HTMLButtonElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const items = loading ? [] : navigationForRole(user?.role);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenu({ open: false, pathname });
        toggleRef.current?.focus();
      }
    }
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !headerRef.current?.contains(event.target)) setMenu({ open: false, pathname });
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => { document.removeEventListener('keydown', onKeyDown); document.removeEventListener('pointerdown', onPointerDown); };
  }, [open, pathname]);

  async function signOut() {
    setMenu({ open: false, pathname });
    try { await logout(); router.push('/'); }
    catch { router.push('/login?notice=logout-unconfirmed'); }
  }

  return <header ref={headerRef} className="sticky top-3 z-40 mx-auto w-[calc(100%-1.5rem)] max-w-[88rem] rounded-full border border-line bg-surface/95 shadow-soft backdrop-blur-md sm:top-4 sm:w-[calc(100%-2rem)]">
    <Container className="flex min-h-[4.25rem] items-center justify-between gap-3 px-4 sm:px-6 lg:px-7">
      <Link href="/" aria-label="WAYORA home" className="group inline-flex shrink-0 items-center gap-2 rounded-full text-foreground focus-visible:ring-2 focus-visible:ring-brand">
        <svg aria-hidden="true" viewBox="0 0 36 36" className="size-8 text-brand" fill="none"><circle cx="18" cy="18" r="15" stroke="currentColor" strokeWidth="1.5"/><path d="m18 3 3 12-3 3-3-3 3-12Zm15 15-12 3-3-3 3-3 12 3ZM18 33l-3-12 3-3 3 3-3 12ZM3 18l12-3 3 3-3 3L3 18Z" fill="currentColor"/><circle cx="18" cy="18" r="2" fill="var(--accent)"/></svg>
        <span className="font-display text-lg font-extrabold tracking-tight sm:text-xl">WAYORA</span>
      </Link>

      <nav aria-label="Primary navigation" className="hidden min-w-0 items-center gap-0.5 min-[1440px]:flex">
        {loading && <div aria-hidden="true" className="flex gap-2"><span className="h-9 w-16 animate-pulse rounded-full bg-surface-muted"/><span className="h-9 w-14 animate-pulse rounded-full bg-surface-muted"/><span className="h-9 w-20 animate-pulse rounded-full bg-surface-muted"/><span className="h-9 w-16 animate-pulse rounded-full bg-surface-muted"/></div>}
        {items.map((item) => { const active = isNavigationItemActive(pathname, item); return <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined} className={`min-h-10 whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold transition-colors ${active ? 'bg-brand text-white dark:text-background' : 'text-muted hover:bg-surface-muted hover:text-foreground'}`}>{item.label}</Link>; })}
      </nav>

      <div className="ml-auto hidden shrink-0 items-center gap-2 min-[1440px]:flex">
        <ThemeToggle />
        <NotificationBell />
        {loading ? <span aria-label="Restoring session" className="h-9 w-20 animate-pulse rounded-full bg-surface-muted" /> : user ? <><Link href="/account" aria-current={pathname.startsWith('/account') ? 'page' : undefined} className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-foreground hover:bg-surface-muted">Account</Link><Button variant="outline" size="sm" onClick={() => void signOut()}>Log out</Button></> : <><Link href="/login" className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-foreground hover:bg-surface-muted">Log in</Link><Link href="/register" className="inline-flex min-h-11 items-center rounded-full bg-brand px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-hover dark:text-background">Create account</Link></>}
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1 min-[1440px]:hidden">
        <ThemeToggle />
        <NotificationBell />
        <button ref={toggleRef} type="button" aria-label={open ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setMenu({ open: !open, pathname })} className="inline-grid min-h-11 min-w-11 place-items-center rounded-full text-foreground hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-brand">
          {open ? <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 6 12 12M18 6 6 18"/></svg> : <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7h16M4 12h16M4 17h16"/></svg>}
        </button>
      </div>
    </Container>

    <nav id="mobile-navigation" hidden={!open} aria-label="Mobile primary navigation" className="mx-3 mb-3 rounded-card border border-line bg-surface p-2 shadow-menu min-[1440px]:hidden">
      <div className="grid max-h-[min(72vh,36rem)] gap-1 overflow-y-auto">
        {loading && <div role="status" className="grid gap-2 p-3" aria-label="Restoring session"><span className="h-10 animate-pulse rounded-lg bg-surface-muted"/><span className="h-10 animate-pulse rounded-lg bg-surface-muted"/><span className="h-10 animate-pulse rounded-lg bg-surface-muted"/></div>}
        {items.map((item) => { const active = isNavigationItemActive(pathname, item); return <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined} onClick={() => setMenu({ open: false, pathname })} className={`flex min-h-12 flex-col justify-center rounded-control px-4 py-2 ${active ? 'bg-brand text-white dark:text-background' : 'text-foreground hover:bg-surface-muted'}`}><span className="text-sm font-semibold">{item.label}</span><span className={`text-xs ${active ? 'text-white/80 dark:text-background/80' : 'text-muted'}`}>{item.description}</span></Link>; })}
        {!loading && <div className="mt-1 grid grid-cols-2 gap-2 border-t border-line pt-2">{user ? <><Link href="/account" onClick={() => setMenu({ open: false, pathname })} className="inline-flex min-h-11 items-center justify-center rounded-full border border-line px-3 text-sm font-semibold">Account</Link><Button variant="outline" onClick={() => void signOut()}>Log out</Button></> : <><Link href="/login" onClick={() => setMenu({ open: false, pathname })} className="inline-flex min-h-11 items-center justify-center rounded-full border border-line px-3 text-sm font-semibold">Log in</Link><Link href="/register" onClick={() => setMenu({ open: false, pathname })} className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand px-3 text-sm font-semibold text-white dark:text-background">Create account</Link></>}</div>}
        {loading && <div role="status" className="m-3 h-10 animate-pulse rounded-full bg-surface-muted" aria-label="Restoring session" />}
      </div>
    </nav>
  </header>;
}
