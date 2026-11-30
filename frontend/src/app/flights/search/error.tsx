'use client'; // Error boundaries must be Client Components.

import Link from 'next/link';
import { useEffect } from 'react';
import { Button } from '../../../components/ui/button';
import { FeedbackMessage } from '../../../components/ui/feedback-message';

/** Unexpected failures while rendering the search; expected API errors are shown inside the page instead. */
export default function FlightSearchError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 items-center px-4 py-16">
      <FeedbackMessage
        tone="error"
        title="Flight search could not be shown"
        action={<><Button onClick={() => retry()}>Try again</Button><Link href="/flights/search" className="text-sm font-medium underline">Start a new search</Link></>}
      >
        Something went wrong while loading flights. Your search is still in the address, so trying again keeps it.
      </FeedbackMessage>
    </div>
  );
}
