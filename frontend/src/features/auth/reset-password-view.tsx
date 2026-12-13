'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../components/auth/auth-provider';
import { Container } from '../../components/layout/container';
import { Button } from '../../components/ui/button';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { TextField } from '../../components/ui/text-field';
import { resetPassword } from '../../lib/api/auth';
import type { ApiError } from '../../types/api';

export function ResetPasswordView({ token, hasTokenQuery }: { token: string | null; hasTokenQuery: boolean }) {
  const router = useRouter();
  const { logout } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [formError, setFormError] = useState('');
  const [pending, setPending] = useState(false);
  const [complete, setComplete] = useState(false);
  const validToken = Boolean(token && token.length >= 20);

  useEffect(() => {
    if (hasTokenQuery && window.location.search) {
      window.history.replaceState(null, '', '/reset-password');
    }
  }, [hasTokenQuery]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');
    setFieldError('');
    if (!validToken) return;
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setFieldError('Use at least 8 characters, including a letter and a number.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setFieldError('The passwords do not match.');
      return;
    }

    setPending(true);
    try {
      await resetPassword({ token: token!, newPassword });
      setComplete(true);
      // A reset revokes all sessions. Clear any in-memory signed-in state as well.
      await logout().catch(() => undefined);
    } catch (cause) {
      const failure = cause as Partial<ApiError>;
      if (failure.statusCode === 400) {
        setFormError('This password reset link is invalid, expired, or has already been used. Request a new link to continue.');
      } else if (failure.statusCode === 503 || failure.statusCode === 0) {
        setFormError('Password reset is temporarily unavailable. Please try again shortly.');
      } else {
        setFormError('Your password could not be reset right now. Please try again.');
      }
    } finally {
      setPending(false);
    }
  }

  return <Container className="grid min-h-[72vh] place-items-center py-12 sm:py-16">
    <section className="w-full max-w-[34rem] rounded-card border border-line bg-surface p-6 shadow-[var(--shadow-soft)] sm:p-10">
      <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">Choose a new password.</h1>
      <p className="mt-3 text-muted">Use at least 8 characters, with a letter and a number.</p>
      {!validToken ? <div className="mt-7 grid gap-5">
        <FeedbackMessage tone="error" title="Reset link unavailable">This password reset link is missing or invalid. Request a new link to continue.</FeedbackMessage>
        <Link className="font-semibold text-brand underline underline-offset-4" href="/forgot-password">Request another reset link</Link>
      </div> : complete ? <div className="mt-7 grid gap-5">
        <FeedbackMessage tone="success" title="Password updated">Your password has been changed and your sessions have been signed out. Sign in with your new password.</FeedbackMessage>
        <Button onClick={() => router.replace('/login?notice=password-reset')}>Continue to sign in</Button>
      </div> : <form onSubmit={submit} noValidate className="mt-7 grid gap-5">
        {formError && <FeedbackMessage tone="error" title="Password could not be reset">{formError}</FeedbackMessage>}
        <TextField id="reset-new-password" label="New password" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" required error={fieldError && fieldError.startsWith('Use at least') ? fieldError : undefined} />
        <TextField id="reset-confirm-password" label="Confirm new password" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" required error={fieldError && fieldError.startsWith('The passwords') ? fieldError : undefined} />
        <Button type="submit" isLoading={pending} className="w-full">{pending ? 'Updating password…' : 'Set new password'}</Button>
        <Link className="text-center text-sm font-semibold text-brand underline underline-offset-4" href="/login">Back to sign in</Link>
      </form>}
    </section>
  </Container>;
}
