import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TextField } from './text-field';

describe('TextField', () => {
  it('associates labels, hints, and validation errors with the input', () => {
    render(<TextField id="check-in" label="Check-in date" hint="Use the hotel local date" error="Enter a valid date" />);
    const input = screen.getByLabelText('Check-in date');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'check-in-hint check-in-error');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid date');
  });

  it('fills its grid column and uses the shared 44px control height', () => {
    render(<TextField id="destination" label="Destination" />);
    const input = screen.getByLabelText('Destination');
    expect(input).toHaveClass('h-11', 'w-full', 'min-w-0');
    expect(input.parentElement).toHaveClass('w-full', 'min-w-0');
  });
});
