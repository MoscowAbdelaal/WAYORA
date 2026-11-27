'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { Button } from '../../../components/ui/button';
import { FeedbackMessage } from '../../../components/ui/feedback-message';

export default function HotelSearchError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 items-center px-4 py-16">
      <FeedbackMessage
        tone="error"
        title="Hotel search is unavailable"
        action={<><Button onClick={() => reset()}>Try again</Button><Link href="/hotels/search" className="text-sm font-medium underline">Start a new search</Link></>}
      >
        The search could not be loaded. Your dates are still in the address if you entered them.
      </FeedbackMessage>
    </div>
  );
}
