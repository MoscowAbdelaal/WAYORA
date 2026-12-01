'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Container } from '../components/layout/container';
import { Button } from '../components/ui/button';

export default function RouteError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const router = useRouter();
  useEffect(() => { console.error('WAYORA route rendering failed', error.digest); }, [error.digest]);
  return <Container className="grid min-h-[62vh] place-items-center py-16"><section role="alert" className="max-w-xl text-center"><p className="font-display text-sm font-bold uppercase tracking-[0.14em] text-danger">A route error</p><h1 className="mt-3 font-display text-3xl font-bold">We couldn’t load this page.</h1><p className="mt-3 text-muted">Your saved plans and bookings are unchanged. Try again, or return to the home page.</p><div className="mt-6 flex justify-center gap-3"><Button onClick={retry}>Try again</Button><Button variant="outline" onClick={() => router.push('/')}>Home</Button></div></section></Container>;
}
