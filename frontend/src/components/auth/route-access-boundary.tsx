'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { getDefaultAuthenticatedPath, decideRouteAccess } from '../../lib/config/route-access';
import { useAuth } from './auth-provider';
import { Container } from '../layout/container';
import { Spinner } from '../ui/spinner';
import { FeedbackMessage } from '../ui/feedback-message';
import { Button } from '../ui/button';

export function RouteAccessBoundary({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const { user, loading, loginRedirectPending, clearLoginRedirectPending } = useAuth();
  const decision = decideRouteAccess(user, pathname, loading);

  useEffect(() => {
    if (loginRedirectPending && pathname !== '/login' && pathname !== '/register') {
      clearLoginRedirectPending();
    }
    if (decision === 'authenticated-home' && user && !loginRedirectPending) {
      router.replace(user.mustChangePassword ? '/account/change-password' : '/account');
      return;
    }
    if (decision === 'login') {
      const current = `${pathname}${window.location.search}`;
      const isExistingBookingResume = /^\/(?:flight-bookings\/new|hotel-bookings\/new|bookings\/[^/]+\/[^/]+\/payment)/.test(pathname);
      const parameter = isExistingBookingResume ? 'returnTo' : 'next';
      router.replace(`/login?${parameter}=${encodeURIComponent(current)}`);
      return;
    }
    if (decision === 'change-password') {
      router.replace('/account/change-password');
      return;
    }
    if (decision === 'forbidden') router.replace('/forbidden');
  }, [decision, pathname, router, user, loginRedirectPending, clearLoginRedirectPending]);

  if (decision === 'loading') return <Container className="grid min-h-[52vh] place-items-center"><Spinner label="Restoring your session…" /></Container>;
  if (decision === 'authenticated-home') return <Container className="grid min-h-[52vh] place-items-center"><Spinner label="Opening your account…" /></Container>;
  if (decision === 'login') return <Container className="grid min-h-[52vh] place-items-center"><Spinner label="Taking you to sign in…" /></Container>;
  if (decision === 'change-password') return <Container className="grid min-h-[52vh] place-items-center"><Spinner label="Opening password update…" /></Container>;
  if (decision === 'forbidden' && user) return <Container className="py-16"><FeedbackMessage tone="error" title="This area is not available to your account">Your current role does not have access to this page.</FeedbackMessage><Button className="mt-5" onClick={() => router.replace(getDefaultAuthenticatedPath(user))}>Go to my WAYORA home</Button></Container>;
  if (decision === 'verify-email') return <Container className="py-16"><FeedbackMessage tone="info" title="Verify your email to continue">Open the verification link in your inbox, then return to this booking.</FeedbackMessage></Container>;
  return <>{children}</>;
}
