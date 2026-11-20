'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { Button } from '../../../components/ui/button';

/** Network or server failures while loading hotel details. Unknown hotels use not-found.tsx. */
export default function HotelDetailsError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">We couldn&apos;t load this hotel</h1>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        The hotel service is unavailable or did not respond. Check your connection and try again.
      </p>
      <div className="flex items-center gap-4">
        <Button onClick={() => reset()}>Try again</Button>
        <Link href="/" className="text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">
          Back to home
        </Link>
      </div>
    </div>
  );
}
