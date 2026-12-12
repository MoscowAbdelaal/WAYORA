'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Container } from '../../components/layout/container';
import { Button } from '../../components/ui/button';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { TextField } from '../../components/ui/text-field';
import { requestPasswordReset } from '../../lib/api/auth';
import type { ApiError } from '../../types/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Review the email address marked below.');
      return;
    }

    setPending(true);
    try {
      await requestPasswordReset(email.trim());
      setSubmitted(true);
    } catch (cause) {
      const status = (cause as Partial<ApiError>).statusCode;
      setError(status === 503 || status === 0
        ? 'Password recovery is temporarily unavailable. Try again shortly.'
        : 'We could not process the request right now. Please try again.');
    } finally {
      setPending(false);
    }
  }

  return <Container className="grid min-h-[72vh] place-items-center py-12 sm:py-16">
    <section className="w-full max-w-[34rem] rounded-card border border-line bg-surface p-6 shadow-[var(--shadow-soft)] sm:p-10">
      <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">Reset your password.</h1>
      <p className="mt-3 text-muted">Enter the email address associated with your WAYORA account.</p>
      {submitted ? <div className="mt-7 grid gap-5">
        <FeedbackMessage tone="success" title="Check your inbox">If an account exists for that email, a password reset link has been sent. The link expires after 30 minutes.</FeedbackMessage>
        <p className="text-sm text-muted">For privacy, this confirmation is the same whether or not an account exists.</p>
        <Link className="font-semibold text-brand underline underline-offset-4" href="/login">Return to sign in</Link>
      </div> : <form onSubmit={submit} noValidate className="mt-7 grid gap-5">
        {error && <FeedbackMessage tone="error" title="Request not completed">{error}</FeedbackMessage>}
        <TextField id="forgot-password-email" label="Email address" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" autoCapitalize="none" inputMode="email" required error={error === 'Review the email address marked below.' ? 'Enter a valid email address.' : undefined} />
        <Button type="submit" isLoading={pending} className="w-full">{pending ? 'Sending request…' : 'Email me a reset link'}</Button>
        <Link className="text-center text-sm font-semibold text-brand underline underline-offset-4" href="/login">Back to sign in</Link>
      </form>}
    </section>
  </Container>;
}
