'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Container } from '../../components/layout/container';
import { TextField } from '../../components/ui/text-field';
import { Button } from '../../components/ui/button';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { register } from '../../lib/api/auth';
import { apiFieldErrors } from '../../lib/api/field-errors';
import type { ApiError } from '../../types/api';

type FieldErrors = { name?: string; email?: string; password?: string; confirm?: string; consent?: string; form?: string };

function registrationFailure(error: unknown, setFieldError: (field: string, message: string) => void) {
  const failure = error as Partial<ApiError>;
  if (failure.statusCode === 409) return 'An account with this email address already exists. Try signing in instead.';
  if (failure.statusCode === 503 || failure.statusCode === 0) return 'Registration is temporarily unavailable. Try again shortly.';
  const fields = apiFieldErrors(error);
  if (failure.statusCode === 400 && Object.keys(fields).length) {
    Object.entries(fields).forEach(([field, message]) => setFieldError(field, message));
    return 'Review the fields marked below.';
  }
  return Array.isArray(failure.message) ? failure.message.join(' ') : failure.message || 'Your account could not be created.';
}

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '', consent: false });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  function update<K extends keyof typeof form>(field: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [field]: value }));
    if (errors[field as keyof FieldErrors]) setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function validate() {
    const next: FieldErrors = {};
    if (!form.name.trim()) next.name = 'Enter your name.';
    if (!form.email.trim()) next.email = 'Enter your email address.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'Enter a valid email address.';
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) next.password = 'Use at least 8 characters, including a letter and a number.';
    if (form.password !== form.confirm) next.confirm = 'The passwords do not match.';
    if (!form.consent) next.consent = 'Accept the Terms & Conditions and Privacy Policy to continue.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      await register({ name: form.name.trim(), email: form.email.trim(), password: form.password, termsAndPrivacyConsent: true });
      router.replace('/login?notice=registered');
    } catch (error) {
      const formError = registrationFailure(error, (field, message) => {
        const key = field === 'name' ? 'name' : field === 'email' ? 'email' : field === 'password' ? 'password' : field === 'termsAndPrivacyConsent' ? 'consent' : undefined;
        if (key) setErrors((current) => ({ ...current, [key]: message }));
      });
      setErrors((current) => ({ ...current, form: formError }));
    } finally { setSaving(false); }
  }

  return <Container className="grid min-h-[72vh] place-items-center py-12 sm:py-16">
    <section className="w-full max-w-[34rem] rounded-card border border-line bg-surface p-6 shadow-[var(--shadow-soft)] sm:p-10">
      <div className="mb-8"><h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">Make room for the trip.</h1><p className="mt-3 text-muted">Create an account to bring bookings and plans together.</p></div>
      <form onSubmit={submit} noValidate className="grid gap-5">
        {errors.form && <FeedbackMessage tone="error" title="Registration could not be completed">{errors.form}</FeedbackMessage>}
        <TextField id="register-name" label="Full name" value={form.name} onChange={(event) => update('name', event.target.value)} autoComplete="name" required error={errors.name} />
        <TextField id="register-email" label="Email address" type="email" value={form.email} onChange={(event) => update('email', event.target.value)} autoComplete="email" autoCapitalize="none" inputMode="email" required error={errors.email} />
        <TextField id="register-password" label="Password" type="password" hint="At least 8 characters, with a letter and a number." value={form.password} onChange={(event) => update('password', event.target.value)} autoComplete="new-password" required error={errors.password} />
        <TextField id="register-confirm" label="Confirm password" type="password" value={form.confirm} onChange={(event) => update('confirm', event.target.value)} autoComplete="new-password" required error={errors.confirm} />
        <div className="grid gap-1.5">
          <label className="flex min-h-11 items-start gap-3 text-sm leading-6 text-foreground"><input type="checkbox" checked={form.consent} onChange={(event) => update('consent', event.target.checked)} className="mt-1 size-4 shrink-0 rounded border-line" aria-invalid={errors.consent ? true : undefined} aria-describedby={errors.consent ? 'register-consent-error' : undefined} required /><span>I agree to the <Link href="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand underline underline-offset-4">Terms &amp; Conditions</Link> and <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand underline underline-offset-4">Privacy Policy</Link>.</span></label>
          {errors.consent && <p id="register-consent-error" role="alert" className="text-sm font-medium text-danger">{errors.consent}</p>}
        </div>
        <Button type="submit" isLoading={saving} className="mt-1 w-full">{saving ? 'Creating account…' : 'Create account'}</Button>
      </form>
      <p className="mt-7 text-sm text-muted">Already have an account? <Link className="font-semibold text-brand underline underline-offset-4" href="/login">Sign in</Link></p>
    </section>
  </Container>;
}
