'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Button } from '../../../components/ui/button';
import { FeedbackMessage } from '../../../components/ui/feedback-message';
import { apiStatus, flightErrorText } from '../../../lib/flights/api-errors';
import { loginRedirectHref } from '../../../lib/flights/booking-handoff';

/**
 * Failure states for moderator screens: 401 -> sign in again (and come back), 403 -> access denied,
 * 404 -> not found, anything else -> the backend's message with a retry.
 */
export function RequestFailure({ error, onRetry, notFoundTitle = 'Flight not found' }: { error: unknown; onRetry?: () => void; notFoundTitle?: string }) {
  const pathname = usePathname() ?? '/flights/manage';
  const status = apiStatus(error);
  if (status === 401) {
    return (
      <FeedbackMessage tone="error" title="Your session has ended" action={<Link href={loginRedirectHref(pathname)} className="text-sm font-medium underline">Sign in again</Link>}>
        Sign in again to continue managing flights. You will come back to this page.
      </FeedbackMessage>
    );
  }
  if (status === 403) {
    return (
      <FeedbackMessage tone="error" title="Access denied" action={<Link href="/flights/search" className="text-sm font-medium underline">Search flights instead</Link>}>
        {flightErrorText(error)}
      </FeedbackMessage>
    );
  }
  if (status === 404) {
    return (
      <FeedbackMessage tone="error" title={notFoundTitle} action={<Link href="/flights/manage" className="text-sm font-medium underline">Back to your flights</Link>}>
        It does not exist or does not belong to your airline.
      </FeedbackMessage>
    );
  }
  return (
    <FeedbackMessage tone="error" title="Something went wrong" action={onRetry ? <Button size="sm" variant="outline" onClick={onRetry}>Try again</Button> : undefined}>
      {flightErrorText(error)}
    </FeedbackMessage>
  );
}
