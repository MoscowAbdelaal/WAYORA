'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Spinner } from '../ui/spinner';
import { useAuth } from './auth-provider';

export function ProtectedRoute({ children, returnTo }: { children: ReactNode; returnTo?: string }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      const destination = returnTo ?? `${pathname || '/'}${window.location.search}`;
      const parameter = returnTo || /^\/(?:flight-bookings\/new|hotel-bookings\/new|bookings\/[^/]+\/[^/]+\/payment)/.test(pathname || '') ? 'returnTo' : 'next';
      router.replace(`/login?${parameter}=${encodeURIComponent(destination)}`);
    }
  }, [loading, user, pathname, returnTo, router]);

  if (loading || !user) return <div className="mx-auto flex min-h-80 max-w-3xl items-center justify-center px-4"><Spinner label="Checking your session…" /></div>;
  return children;
}
