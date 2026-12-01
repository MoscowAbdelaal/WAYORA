'use client';

import Link from 'next/link';
import { useAuth } from '../../../components/auth/auth-provider';

export const AIRLINE_MODERATOR = 'Airline Moderator';
export const MANAGE_FLIGHTS_PATH = '/flights/manage';

/**
 * Role-aware entry point to flight management, shown only to airline moderators. The role comes from /auth/me
 * through the shared AuthProvider. Hiding the link is a convenience; the backend still checks every request.
 */
export function ManageFlightsLink({ mobile = false, onNavigate }: { mobile?: boolean; onNavigate?: () => void }) {
  const { user, loading } = useAuth();
  if (loading || user?.role !== AIRLINE_MODERATOR) return null;
  return (
    <Link
      href={MANAGE_FLIGHTS_PATH}
      onClick={onNavigate}
      className={
        mobile
          ? 'rounded-lg px-3 py-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800'
          : 'hidden rounded-lg px-3 py-2 text-sm font-semibold text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 md:inline-flex dark:text-blue-300'
      }
    >
      Manage flights
    </Link>
  );
}
