import type { ReactNode } from 'react';
import { FeedbackMessage } from './feedback-message';
import { Button } from './button';

export function ErrorState({ title, message, onRetry, retryLabel = 'Try again', action }: { title: string; message: string; onRetry?: () => void; retryLabel?: string; action?: ReactNode }) {
  return <FeedbackMessage tone="error" title={title} action={<>{action}{onRetry && <Button variant="outline" onClick={onRetry}>{retryLabel}</Button>}</>}>{message}</FeedbackMessage>;
}
