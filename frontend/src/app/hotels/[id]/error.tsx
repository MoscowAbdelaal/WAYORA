'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { Button } from '../../../components/ui/button';
import { FeedbackMessage } from '../../../components/ui/feedback-message';

/** Network or server failures while loading hotel details. Unknown hotels use not-found.tsx. */
export default function HotelDetailsError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 items-center px-4 py-16">
      <FeedbackMessage
        tone="error"
        title="We couldn&apos;t load this hotel"
        action={<><Button onClick={() => reset()}>Try again</Button><Link href="/" className="text-sm font-medium underline">Back to home</Link></>}
      >
        The hotel service is unavailable or did not respond. Check your connection and try again.
      </FeedbackMessage>
    </div>
  );
}
