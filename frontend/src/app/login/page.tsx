'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Container } from '../../components/layout/container';
import { TextField } from '../../components/ui/text-field';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../components/auth/auth-provider';
import { messageFor } from '../../lib/api/auth';

export default function LoginPage() {
  const router = useRouter(); const { login } = useAuth(); const [returnTo, setReturnTo] = useState('');
  useEffect(() => {
    // Read the non-sensitive route hint only; credentials remain cookie-managed.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReturnTo(new URLSearchParams(window.location.search).get('returnTo') || '');
  }, []);
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
  async function submit(event: React.FormEvent) { event.preventDefault(); setError(''); if (!email || !password) return setError('Enter your email and password.'); setSaving(true); try { const user = await login({ email, password, returnTo: returnTo || undefined }); router.replace(returnTo || (user.mustChangePassword ? '/account?changePassword=1' : '/account')); } catch (cause) { setError(messageFor(cause, 'Unable to log in. Check your email and password.')); } finally { setSaving(false); } }
  return <Container className="py-10"><div className="mx-auto max-w-lg"><h1 className="text-3xl font-bold">Log in to WAYORA</h1><p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">Your credentials are sent only to the secure backend session endpoint.</p><form onSubmit={submit} className="mt-8 space-y-4" noValidate><TextField id="login-email" label="Email address" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /><TextField id="login-password" label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}<Button type="submit" isLoading={saving} className="w-full">Log in</Button></form><p className="mt-6 text-sm text-zinc-600 dark:text-zinc-300">New to WAYORA? <Link className="font-medium text-blue-600 underline" href="/register">Create an account</Link>.</p></div></Container>;
}
