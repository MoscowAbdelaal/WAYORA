'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Container } from '../../../components/layout/container';
import { TextField } from '../../../components/ui/text-field';
import { Button } from '../../../components/ui/button';
import { FeedbackMessage } from '../../../components/ui/feedback-message';
import { changePassword, messageFor } from '../../../lib/api/auth';
import type { ApiError } from '../../../types/api';
import { useAuth } from '../../../components/auth/auth-provider';
import { apiFieldErrors } from '../../../lib/api/field-errors';

function passwordError(error: unknown) {
  const failure = error as Partial<ApiError>;
  if (failure.statusCode === 400) return Array.isArray(failure.message) ? failure.message.join(' ') : failure.message || 'The current password or new password is not valid.';
  if (failure.statusCode === 401) {
    if (failure.message === 'Current password is incorrect') return 'Your current password is incorrect.';
    return 'Your session ended. Sign in again before changing your password.';
  }
  if (failure.statusCode === 503 || failure.statusCode === 0) return 'Password update is temporarily unavailable. Try again shortly.';
  return messageFor(error, 'Your password was not changed. Try again.');
}

export default function ChangePasswordPage() {
  const router = useRouter();
  const { logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setFieldErrors({});
    if (!currentPassword) { setError('Enter your current password.'); return; }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) { setError('Use at least 8 characters, including a letter and a number.'); return; }
    if (newPassword !== confirmPassword) { setError('The new passwords do not match.'); return; }
    setSaving(true);
    try {
      await changePassword({ currentPassword, newPassword });
      await logout().catch(() => undefined);
      router.replace('/login?notice=password-changed');
    } catch (cause) { setFieldErrors(apiFieldErrors(cause)); setError(passwordError(cause)); setSaving(false); }
  }

  return <Container className="grid min-h-[72vh] place-items-center py-12 sm:py-16"><section className="w-full max-w-[34rem] rounded-card border border-line bg-surface p-6 shadow-[var(--shadow-soft)] sm:p-10">
    <Link href="/account" className="text-sm font-semibold text-brand underline underline-offset-4">Back to account</Link>
    <h1 className="mt-6 font-display text-4xl font-bold tracking-tight">Change password</h1>
    <p className="mt-3 text-sm leading-6 text-muted">After it changes, WAYORA signs out all active sessions. Sign in again with your new password.</p>
    <form onSubmit={submit} noValidate className="mt-7 grid gap-5">
      {error && <FeedbackMessage tone="error" title="Password not changed">{error}</FeedbackMessage>}
      <TextField id="current-password" label="Current password" type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" required error={fieldErrors.currentPassword} />
      <TextField id="new-password" label="New password" type="password" hint="At least 8 characters, with a letter and a number." value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" required error={fieldErrors.newPassword} />
      <TextField id="confirm-password" label="Confirm new password" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" required />
      <Button type="submit" isLoading={saving} className="mt-1 w-full">{saving ? 'Updating password…' : 'Update password'}</Button>
    </form>
  </section></Container>;
}
