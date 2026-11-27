import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TextField } from './text-field';

describe('TextField', () => {
  it('associates labels, hints, and validation errors with the input', () => {
    render(<TextField id="field" label="Field" hint="Hint" error="Invalid" />);
    expect(screen.getByLabelText('Field')).toHaveAttribute('aria-describedby', 'field-hint field-error');
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid');
  });
});
