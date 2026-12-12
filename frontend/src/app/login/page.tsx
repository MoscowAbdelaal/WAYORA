'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { Container } from '../../components/layout/container';
import { TextField } from '../../components/ui/text-field';
import { Button } from '../../components/ui/button';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { useAuth } from '../../components/auth/auth-provider';
import { getDefaultAuthenticatedPath, isSafeBackendReturnTo, isSafeLoginNext } from '../../lib/config/route-access';
import type { ApiError } from '../../types/api';

function loginMessage(error: unknown) {
  const failure = error as Partial<ApiError>;
  const status = failure?.statusCode;
  if (status === 401) return 'The email address or password is incorrect. Check them and try again.';
  if (status === 403) {
    if (failure.message === 'Account suspended') return 'This account has been suspended. Contact the WAYORA team if you believe this is a mistake.';
    return 'This account cannot sign in right now. Contact the WAYORA team if you need help.';
  }
  if (status === 429) return 'There have been too many attempts. Wait a little before trying again.';
  if (status === 503 || status === 0) return 'Sign in is temporarily unavailable. Try again shortly.';
  const message = (error as Partial<ApiError>)?.message;
  return Array.isArray(message) ? message.join(' ') : message || 'Sign in could not be completed.';
}

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [search, setSearch] = useState({ next: '', returnTo: '', notice: '' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // Read route hints from the URL only; credentials and session remain cookie-managed.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSearch({ next: params.get('next') || '', returnTo: params.get('returnTo') || '', notice: params.get('notice') || '' });
  }, []);

  function validate() {
    const next: typeof errors = {};
    if (!email.trim()) next.email = 'Enter your email address.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'Enter a valid email address.';
    if (!password) next.password = 'Enter your password.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      const returnTo = isSafeBackendReturnTo(search.returnTo) ? search.returnTo : undefined;
      const user = await login({ email: email.trim(), password, ...(returnTo ? { returnTo } : {}) });
      const destination = user.mustChangePassword
        ? getDefaultAuthenticatedPath(user)
        : returnTo ?? (isSafeLoginNext(search.next) ? search.next : getDefaultAuthenticatedPath(user));
      router.replace(destination);
    } catch (error) {
      const failure = error as Partial<ApiError>;
      const fieldErrors: typeof errors = {};
      if (failure.statusCode === 400 && failure.errors?.length) {
        failure.errors.forEach((item) => {
          const message = item.messages.join(' ');
          if (item.field === 'email') fieldErrors.email = message;
          else if (item.field === 'password') fieldErrors.password = message;
        });
      }
      setErrors({ ...fieldErrors, form: failure.statusCode === 400 && failure.errors?.length ? 'Review the fields marked below.' : loginMessage(error) });
    } finally {
      setSaving(false);
    }
  }

  return <Container className="grid min-h-[72vh] place-items-center py-12 sm:py-16">
    <section className="w-full max-w-[34rem] rounded-card border border-line bg-surface p-6 shadow-[var(--shadow-soft)] sm:p-10">
      <div className="mb-8 max-w-[28rem]"><h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">Welcome back.</h1><p className="mt-3 text-muted">Pick up the plans you’ve already started.</p></div>
      {search.notice === 'password-changed' && <FeedbackMessage tone="success" title="Password updated">Sign in again with your new password. Other sessions have been signed out.</FeedbackMessage>}
      {search.notice === 'password-reset' && <FeedbackMessage tone="success" title="Password reset complete">Sign in with your new password. Other sessions have been signed out.</FeedbackMessage>}
      {search.notice === 'registered' && <FeedbackMessage tone="success" title="Account created">You can sign in with the email and password you registered.</FeedbackMessage>}
      {search.notice === 'session-expired' && <FeedbackMessage tone="info" title="Your session ended">Sign in again to continue where you left off.</FeedbackMessage>}
      {search.notice === 'logout-unconfirmed' && <FeedbackMessage tone="error" title="Sign out could not be confirmed">The service did not confirm the sign-out request. Retry after the service is available, especially before using a shared device.</FeedbackMessage>}
      <form onSubmit={submit} noValidate className="mt-7 grid gap-5">
        {errors.form && <FeedbackMessage tone="error" title="Could not sign in">{errors.form}</FeedbackMessage>}
        <TextField id="login-email" label="Email address" type="email" value={email} onChange={(event) => { setEmail(event.target.value); if (errors.email) setErrors((current) => ({ ...current, email: undefined })); }} onBlur={() => email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && setErrors((current) => ({ ...current, email: 'Enter a valid email address.' }))} autoComplete="email" autoCapitalize="none" inputMode="email" required error={errors.email} />
        <TextField id="login-password" label="Password" type="password" value={password} onChange={(event) => { setPassword(event.target.value); if (errors.password) setErrors((current) => ({ ...current, password: undefined })); }} autoComplete="current-password" required error={errors.password} />
        <Link className="justify-self-end text-sm font-semibold text-brand underline underline-offset-4" href="/forgot-password">Forgot password?</Link>
        <Button type="submit" isLoading={saving} className="mt-1 w-full">{saving ? 'Signing in…' : 'Sign in'}</Button>
      </form>
      <p className="mt-7 text-sm text-muted">New to WAYORA? <Link className="font-semibold text-brand underline underline-offset-4" href="/register">Create an account</Link></p>
    </section>
  </Container>;
}
