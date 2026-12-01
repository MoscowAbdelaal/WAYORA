'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useAuth } from '../../components/auth/auth-provider';
import { Container } from '../../components/layout/container';
import { Spinner } from '../../components/ui/spinner';

export function ItineraryAccess({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  if (loading || !user) return <Container className="flex min-h-80 items-center justify-center py-12"><Spinner label="Checking your session…" /></Container>;
  if (user.mustChangePassword) return <Container className="py-12"><p role="alert">Change your password before managing itineraries.</p><Link className="mt-4 inline-flex underline" href="/account/change-password">Change password</Link></Container>;
  return children;
}
