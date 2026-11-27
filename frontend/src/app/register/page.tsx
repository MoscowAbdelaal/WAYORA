'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Container } from '../../components/layout/container';
import { TextField } from '../../components/ui/text-field';
import { Button } from '../../components/ui/button';
import { register, messageFor } from '../../lib/api/auth';

export default function RegisterPage() {
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '', consent: false });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError(''); setSuccess('');
    if (!form.name.trim() || !form.email.trim()) return setError('Enter your name and email address.');
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) return setError('Password must be at least 8 characters and contain a letter and a digit.');
    if (form.password !== form.confirm) return setError('Passwords do not match.');
    if (!form.consent) return setError('You must accept the terms and privacy policy.');
    setSaving(true);
    try {
      await register({ name: form.name, email: form.email, password: form.password, termsAndPrivacyConsent: true });
      setSuccess('Account created. You can now log in.');
      setForm({ name: '', email: '', password: '', confirm: '', consent: false });
    } catch (cause) { setError(messageFor(cause, 'Registration failed. Check the fields and try again.')); }
    finally { setSaving(false); }
  }

  return <Container className="py-10"><div className="mx-auto max-w-lg"><h1 className="text-3xl font-bold">Create your WAYORA account</h1><p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">Register to manage bookings and travel plans.</p><form onSubmit={submit} className="mt-8 space-y-4" noValidate><TextField id="register-name" label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" required /><TextField id="register-email" label="Email address" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" required /><TextField id="register-password" label="Password" type="password" hint="At least 8 characters, with a letter and a digit." value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" required /><TextField id="register-confirm" label="Confirm password" type="password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password" required /><label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} className="mt-1 size-4" /><span>I accept the terms and privacy policy.</span></label>{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}{success && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{success}</p>}<Button type="submit" isLoading={saving} className="w-full">Create account</Button></form><p className="mt-6 text-sm text-zinc-600 dark:text-zinc-300">Already registered? <Link className="font-medium text-blue-600 underline" href="/login">Log in</Link>.</p></div></Container>;
}
