'use client'; // Error boundaries must be Client Components.

import Link from 'next/link';
import { useEffect } from 'react';
import { Button } from '../../../components/ui/button';
import { FeedbackMessage } from '../../../components/ui/feedback-message';

/** Network or server failures while loading flight details (404s go to not-found.tsx instead). */
export default function FlightDetailsError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 items-center px-4 py-16">
      <FeedbackMessage
        tone="error"
        title="We couldn&apos;t load this flight"
        action={<><Button onClick={() => retry()}>Try again</Button><Link href="/" className="text-sm font-medium underline">Back to home</Link></>}
      >
        The flight service is unavailable or did not respond. Check your connection and try again.
      </FeedbackMessage>
    </div>
  );
}
