import type { Metadata } from 'next';
import { VerifyEmailView } from '../../features/auth/verify-email-view';

export const metadata: Metadata = {
  title: 'Verify your email',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

type VerifyEmailSearchParams = Promise<{ token?: string | string[] }>;

export default async function VerifyEmailPage({ searchParams }: { searchParams: VerifyEmailSearchParams }) {
  const { token } = await searchParams;
  return <VerifyEmailView token={typeof token === 'string' ? token : null} />;
}
