'use client';

import { Button } from '../../../components/ui/button';
import { FeedbackMessage } from '../../../components/ui/feedback-message';
import { apiStatus, flightErrorText } from '../../../lib/flights/api-errors';
import { RequestFailure } from './request-failure';

export type SectionNotice = { tone: 'success'; title: string; body: string } | { tone: 'error'; error: unknown } | null;

/**
 * Result of a save in one section. 409 means the flight changed since it was loaded (status, seats or a competing
 * edit), so it offers a refresh; 401/403/404 use the shared access states; other errors show the backend message.
 */
export function SectionFeedback({ notice, onRefresh }: { notice: SectionNotice; onRefresh: () => void }) {
  if (!notice) return null;
  if (notice.tone === 'success') return <FeedbackMessage tone="success" title={notice.title}>{notice.body}</FeedbackMessage>;
  const status = apiStatus(notice.error);
  if (status === 409) {
    return (
      <FeedbackMessage tone="error" title="The flight changed since you loaded it" action={<Button size="sm" variant="outline" onClick={onRefresh}>Refresh flight</Button>}>
        {flightErrorText(notice.error)}
      </FeedbackMessage>
    );
  }
  if (status === 401 || status === 403 || status === 404) return <RequestFailure error={notice.error} />;
  return <FeedbackMessage tone="error" title="The change was not saved">{flightErrorText(notice.error)}</FeedbackMessage>;
}
