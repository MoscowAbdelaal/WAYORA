'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Container } from './container';
import { isNavigationItemActive, primaryNavigation } from '../../lib/config/navigation';
import { DashboardLink } from '../../features/dashboard/dashboard-link';
import { ManageFlightsLink } from '../../features/flights/manage/manage-flights-link';
import { useAuth } from '../auth/auth-provider';

export function SiteHeader() {
  const pathname = usePathname() ?? '/';
  const [open, setOpen] = useState(false);
  const { user, loading, logout } = useAuth();

  async function signOut() {
    await logout();
    setOpen(false);
  }

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
      <Container className="flex min-h-16 items-center justify-between gap-4">
        <Link href="/" className="rounded-lg text-xl font-extrabold tracking-tight text-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-blue-400">
          WAYORA
          <span className="sr-only"> home</span>
        </Link>
        <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
          {primaryNavigation.map((item) => {
            const active = isNavigationItemActive(pathname, item);
            return <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined} className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 ${active ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white'}`}>{item.label}</Link>;
          })}
          {!loading && (user ? <><Link href="/account" className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">Account</Link><button type="button" onClick={() => void signOut()} className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">Log out</button></> : <><Link href="/login" className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">Log in</Link><Link href="/register" className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">Create account</Link></>)}
        </nav>
        <ManageFlightsLink />
        <DashboardLink />
        <button type="button" aria-label={open ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setOpen((value) => !value)} className="rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500 md:hidden dark:text-zinc-300 dark:hover:bg-zinc-800">
          <span aria-hidden="true" className="text-xl">{open ? '×' : '☰'}</span>
        </button>
      </Container>
      {open && <nav id="mobile-navigation" aria-label="Mobile primary navigation" className="border-t border-zinc-200 bg-white md:hidden dark:border-zinc-800 dark:bg-zinc-950"><Container className="flex flex-col gap-1 py-3">{primaryNavigation.map((item) => <Link key={item.href} href={item.href} onClick={() => setOpen(false)} className="rounded-lg px-3 py-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800">{item.label}<span className="ml-2 text-xs text-zinc-500">{item.description}</span></Link>)}<ManageFlightsLink mobile onNavigate={() => setOpen(false)} />{!loading && (user ? <><Link href="/account" onClick={() => setOpen(false)} className="rounded-lg px-3 py-3 text-sm font-medium text-zinc-700 dark:text-zinc-200">Account</Link><button type="button" onClick={() => void signOut()} className="rounded-lg px-3 py-3 text-left text-sm font-medium text-zinc-700 dark:text-zinc-200">Log out</button></> : <><Link href="/login" onClick={() => setOpen(false)} className="rounded-lg px-3 py-3 text-sm font-medium text-zinc-700 dark:text-zinc-200">Log in</Link><Link href="/register" onClick={() => setOpen(false)} className="rounded-lg px-3 py-3 text-sm font-medium text-zinc-700 dark:text-zinc-200">Create account</Link></>)}</Container></nav>}
    </header>
  );
}