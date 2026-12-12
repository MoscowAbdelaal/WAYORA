'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../components/auth/auth-provider';
import { Container } from '../../components/layout/container';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Spinner } from '../../components/ui/spinner';
import { verifyEmail } from '../../lib/api/auth';

type VerificationState = 'checking' | 'missing' | 'success' | 'unusable' | 'unavailable';

export function VerifyEmailView({ token }: { token: string | null }) {
  const { user, loading: sessionLoading, refresh } = useAuth();
  const [state, setState] = useState<VerificationState>(token ? 'checking' : 'missing');
  const [retry, setRetry] = useState(0);
  const [signedInAfterVerification, setSignedInAfterVerification] = useState(false);
  const lastAttempt = useRef<string | null>(null);

  useEffect(() => {
    if (!token) return;
    if (sessionLoading) return;

    const attemptKey = `${token}:${retry}`;
    if (lastAttempt.current === attemptKey) return;
    lastAttempt.current = attemptKey;

    // Verification tokens are credentials. Remove them from the visible URL
    // immediately; the value remains only in this page's memory for the request.
    if (typeof window !== 'undefined' && window.location.search.includes('token=')) {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('token');
      window.history.replaceState(window.history.state, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);
    }

    setState('checking');
    void verifyEmail(token)
      .then(async () => {
        const currentUser = user ? await refresh() : null;
        setSignedInAfterVerification(Boolean(currentUser));
        setState('success');
      })
      .catch((error: unknown) => {
        const status = (error as { statusCode?: number } | null)?.statusCode;
        setState(status === 400 ? 'unusable' : 'unavailable');
      });
  }, [token, retry, sessionLoading, user, refresh]);

  return (
    <Container className="grid min-h-[65vh] place-items-center py-12 sm:py-16">
      <Card className="w-full max-w-xl p-6 sm:p-10">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">Account security</p>
        <h1 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">Verify your email</h1>
        <p className="mt-3 text-muted">This confirms the email address for your WAYORA account.</p>

        {(sessionLoading || state === 'checking') && (
          <div className="mt-7"><Spinner label="Verifying your email…" /></div>
        )}

        {state === 'missing' && (
          <div className="mt-7 space-y-4">
            <FeedbackMessage tone="error" title="Verification link is incomplete">
              Open the complete link from your verification email. This page did not receive a verification token.
            </FeedbackMessage>
            <Link className="font-semibold text-brand underline underline-offset-4" href="/login">Go to sign in</Link>
          </div>
        )}

        {state === 'success' && (
          <div className="mt-7 space-y-4">
            <FeedbackMessage tone="success" title="Email verified">
              Your verification link was accepted. {signedInAfterVerification
                ? 'Your signed-in session has been refreshed. You can return to your WAYORA plans.'
                : 'You can now sign in and continue with WAYORA.'}
            </FeedbackMessage>
            <Link className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2" href={signedInAfterVerification ? '/' : '/login'}>
              {signedInAfterVerification ? 'Continue to WAYORA' : 'Sign in'}
            </Link>
          </div>
        )}

        {state === 'unusable' && (
          <div className="mt-7 space-y-4">
            <FeedbackMessage tone="error" title="This link can’t be used">
              The link is invalid, expired, or has already been used. Try the latest verification email, or contact the WAYORA team if you still need help.
            </FeedbackMessage>
            <Link className="font-semibold text-brand underline underline-offset-4" href="/login">Go to sign in</Link>
          </div>
        )}

        {state === 'unavailable' && (
          <div className="mt-7 space-y-4">
            <FeedbackMessage tone="error" title="Verification is temporarily unavailable">
              We couldn’t verify this email right now. Try again in a moment. The verification link is not shown here.
            </FeedbackMessage>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => setRetry((attempt) => attempt + 1)}>Try again</Button>
              <Link className="inline-flex min-h-11 items-center px-2 font-semibold text-brand underline underline-offset-4" href="/login">Go to sign in</Link>
            </div>
          </div>
        )}
      </Card>
    </Container>
  );
}
