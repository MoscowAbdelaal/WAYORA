import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FeedbackMessage } from './feedback-message';

describe('FeedbackMessage', () => {
  it('announces errors and renders recovery actions', () => {
    render(
      <FeedbackMessage tone="error" title="Could not load">
        <button type="button">Try again</button>
      </FeedbackMessage>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Could not load');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('announces successful completion as a status', () => {
    render(<FeedbackMessage tone="success" title="Payment verified" />);
    expect(screen.getByRole('status')).toHaveTextContent('Payment verified');
    expect(screen.getByRole('status').className).toContain('dark:bg-surface-muted');
    expect(screen.getByRole('status').className).not.toContain('dark:bg-emerald');
  });
});
