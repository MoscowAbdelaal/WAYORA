'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { Button } from '../../components/ui/button';

/** Re-runs the server render with the same address, so seats and prices are reloaded (stale-data recovery). */
export function RefreshResultsButton({ label = 'Refresh results' }: { label?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button variant="outline" size="sm" isLoading={pending} onClick={() => startTransition(() => router.refresh())}>
      {label}
    </Button>
  );
}
