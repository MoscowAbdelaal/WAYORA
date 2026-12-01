'use client';

import { useRouter } from 'next/navigation';
import { useAuth } from '../../components/auth/auth-provider';
import { Button } from '../../components/ui/button';
import { loginRedirectHref } from '../../lib/flights/booking-handoff';

/**
 * Continues to the booking flow with the selected flight and cabin (FLT-11). Booking is a restricted action, so a
 * guest goes to login first and comes back to the same booking link (ACC-10). The session comes from /auth/me via
 * the shared AuthProvider; nothing is read from browser storage (ACC-19).
 */
export function BookSelectionButton({ href, label, description }: { href: string; label: string; description?: string }) {
  const router = useRouter();
  const { user, loading } = useAuth();
  return (
    <Button
      size="sm"
      isLoading={loading}
      aria-label={description ? `${label}: ${description}` : label}
      onClick={() => router.push(user ? href : loginRedirectHref(href))}
    >
      {loading ? 'Checking session…' : user ? label : `Log in to ${label.charAt(0).toLowerCase()}${label.slice(1)}`}
    </Button>
  );
}
