import type { Metadata } from 'next';
import { ResetPasswordView } from '../../features/auth/reset-password-view';

export const metadata: Metadata = {
  title: 'Choose a new password',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

type ResetSearchParams = Promise<{ token?: string | string[] }>;

export default async function ResetPasswordPage({ searchParams }: { searchParams: ResetSearchParams }) {
  const { token } = await searchParams;
  return <ResetPasswordView token={typeof token === 'string' ? token : null} hasTokenQuery={token !== undefined} />;
}
