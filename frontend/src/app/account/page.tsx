'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { Card } from '../../components/ui/card';
import { TextField } from '../../components/ui/text-field';
import { Button } from '../../components/ui/button';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Spinner } from '../../components/ui/spinner';
import { ConfirmDialog } from '../../components/ui/confirm-dialog';
import { useAuth } from '../../components/auth/auth-provider';
import { deactivateAccount, getProfile, messageFor, updateProfile } from '../../lib/api/auth';
import type { Profile } from '../../lib/api/auth';
import { getReferenceCatalog } from '../../lib/api/reference-data';
import { apiFieldErrors } from '../../lib/api/field-errors';
import { CurrencySelect } from '../../components/ui/reference-pickers';
import type { ReferenceCatalog } from '../../types/reference-data';

export default function AccountPage() {
  const router = useRouter();
  const { logout, refresh } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [referenceCatalog, setReferenceCatalog] = useState<ReferenceCatalog>();
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [profileFieldErrors, setProfileFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [currency, setCurrency] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deactivateError, setDeactivateError] = useState('');
  const [deactivateSaving, setDeactivateSaving] = useState(false);

  const [loadAttempt, setLoadAttempt] = useState(0);
  useEffect(() => { let active = true; getReferenceCatalog().then((value) => { if (active) setReferenceCatalog(value); }).catch(() => undefined); return () => { active = false; }; }, []);
  useEffect(() => {
    let active = true;
    getProfile().then((result) => {
      if (!active) return;
      setProfile(result); setName(result.name); setPhone(result.phoneNumber ?? ''); setCurrency(result.preferredCurrency ?? '');
    }).catch((cause: unknown) => {
      if (active) setError(messageFor(cause, 'Your profile could not be loaded.'));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loadAttempt]);

  function retryLoad() {
    setLoading(true); setError(''); setLoadAttempt((attempt) => attempt + 1);
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setNotice(''); setProfileFieldErrors({});
    if (!name.trim()) { setError('Enter your name before saving.'); return; }
    setProfileSaving(true);
    try {
      const result = await updateProfile({ name: name.trim(), phoneNumber: phone.trim() || undefined, preferredCurrency: currency.trim().toUpperCase() || undefined });
      setProfile(result); setName(result.name); setPhone(result.phoneNumber ?? ''); setCurrency(result.preferredCurrency ?? ''); setEditing(false); setNotice('Your profile has been updated.'); await refresh();
    } catch (cause) { setProfileFieldErrors(apiFieldErrors(cause)); setError(messageFor(cause, 'Your profile was not saved. Review the fields and try again.')); }
    finally { setProfileSaving(false); }
  }

  async function deactivate() {
    setDeactivateSaving(true); setDeactivateError('');
    try {
      await deactivateAccount();
      await logout().catch(() => undefined);
      router.replace('/?notice=account-deactivated');
    } catch (cause) { setDeactivateError(messageFor(cause, 'Account deactivation could not be completed. You are still signed in.')); setDeactivateSaving(false); }
  }

  function cancelEdit() {
    if (!profile) return;
    setName(profile.name); setPhone(profile.phoneNumber ?? ''); setCurrency(profile.preferredCurrency ?? ''); setEditing(false); setError(''); setProfileFieldErrors({});
  }

  if (loading) return <Container className="grid min-h-[60vh] place-items-center py-12"><Spinner label="Loading your account…" /></Container>;
  if (!profile) return <Container className="py-12"><FeedbackMessage tone="error" title="Account unavailable" action={<Button variant="outline" onClick={retryLoad}>Try again</Button>}>{error || 'Your profile could not be loaded.'}</FeedbackMessage></Container>;

  return <Container className="py-10 sm:py-14">
    <PageHeader title="Your account" description={`${profile.email} · ${profile.role}`} />
    <div className="mx-auto grid max-w-4xl gap-5">
      {(error || notice) && <FeedbackMessage tone={error ? 'error' : 'success'} title={error ? 'Profile update failed' : 'Saved'}>{error || notice}</FeedbackMessage>}
      <Card title="Profile" subtitle="Keep the details used across your travel plans up to date." className="p-5 sm:p-7">
        {!editing ? <><dl className="grid gap-5 sm:grid-cols-2"><div><dt className="text-sm font-semibold text-muted">Name</dt><dd className="mt-1 break-words text-foreground">{profile.name}</dd></div><div><dt className="text-sm font-semibold text-muted">Email address</dt><dd className="mt-1 break-all text-foreground">{profile.email}</dd></div><div><dt className="text-sm font-semibold text-muted">Phone number</dt><dd className="mt-1 text-foreground">{profile.phoneNumber || 'Not added'}</dd></div><div><dt className="text-sm font-semibold text-muted">Preferred currency</dt><dd className="mt-1 text-foreground">{profile.preferredCurrency || 'Not set'}</dd></div></dl><Button className="mt-6" variant="outline" onClick={() => setEditing(true)}>Edit profile</Button></> : <form onSubmit={saveProfile} noValidate className="grid gap-5 sm:grid-cols-2"><TextField id="account-name" label="Name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required error={profileFieldErrors.name} /><TextField id="account-email" label="Email address" type="email" value={profile.email} readOnly hint="Email is managed by sign-in and cannot be changed here." /><TextField id="account-phone" label="Phone number" type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} error={profileFieldErrors.phoneNumber} />{referenceCatalog ? <CurrencySelect id="account-currency" label="Preferred currency" catalog={referenceCatalog} value={currency} onChange={setCurrency} error={profileFieldErrors.preferredCurrency} /> : <p role="status" className="text-sm text-muted">Loading supported currencies…</p>}<div className="flex flex-wrap gap-3 sm:col-span-2"><Button type="submit" isLoading={profileSaving} disabled={!referenceCatalog}>{profileSaving ? 'Saving…' : 'Save changes'}</Button><Button type="button" variant="outline" onClick={cancelEdit} disabled={profileSaving}>Cancel</Button></div></form>}
      </Card>

      <Card title="Security" subtitle="Use a unique password and update it whenever you need to.">
        <Link href="/account/change-password" className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-hover dark:text-background">Change password</Link>
      </Card>

      {profile.role === 'Registered User' && <section className="rounded-card border border-danger/40 bg-danger/5 p-5 sm:p-7"><h2 className="font-display text-xl font-bold text-foreground">Deactivate account</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Deactivation signs you out and prevents future sign-in. Existing bookings remain in place. Deactivation may be blocked while you have upcoming confirmed bookings.</p><Button className="mt-5" variant="danger" onClick={() => { setDeactivateError(''); setDeactivateOpen(true); }}>Review deactivation</Button></section>}
    </div>
    <ConfirmDialog open={deactivateOpen} title="Deactivate this account?" busy={deactivateSaving} confirmLabel="Deactivate account" onCancel={() => { if (!deactivateSaving) setDeactivateOpen(false); }} onConfirm={() => void deactivate()}>
      <p>This deactivates your account and signs you out. Existing bookings are preserved. The request will be rejected if upcoming confirmed bookings prevent deactivation.</p>
      {deactivateError && <div role="alert" aria-live="assertive" className="mt-4 rounded-control border border-danger/40 bg-danger/10 p-3 text-danger">{deactivateError}</div>}
    </ConfirmDialog>
  </Container>;
}
