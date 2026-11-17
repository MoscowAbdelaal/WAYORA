'use client'; // Error boundaries must be Client Components.

import Link from 'next/link';
import { useEffect } from 'react';
import { Button } from '../../../components/ui/button';

/** Network or server failures while loading flight details (404s go to not-found.tsx instead). */
export default function FlightDetailsError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">We couldn&apos;t load this flight</h1>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        The flight service is unavailable or did not respond. Check your connection and try again.
      </p>
      <div className="flex items-center gap-4">
        <Button onClick={() => retry()}>Try again</Button>
        <Link
          href="/"
          className="text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
        >
          Back to home
        </Link>
      </div>
    </div>
  );
}
