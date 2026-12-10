import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { NumberStepper } from './number-stepper';

function Harness() {
  const [value, setValue] = useState('1');
  return <NumberStepper id="guests" name="guests" label="Guests" value={value} onChange={setValue} min={1} max={3} />;
}

describe('NumberStepper', () => {
  it('submits the selected number and respects the min/max using buttons and keyboard input', () => {
    render(<Harness />);
    const input = screen.getByRole('spinbutton', { name: 'Guests' });
    expect(input).toHaveValue(1);
    expect(screen.getByRole('button', { name: 'Decrease guests' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Increase guests' }));
    expect(input).toHaveValue(2);
    expect(input).toHaveAttribute('name', 'guests');
    fireEvent.change(input, { target: { value: '9' } });
    fireEvent.blur(input);
    expect(input).toHaveValue(3);
    expect(screen.getByRole('button', { name: 'Increase guests' })).toBeDisabled();
  });

  it('uses the same full-width control height as text fields and pickers', () => {
    render(<Harness />);
    const input = screen.getByRole('spinbutton', { name: 'Guests' });
    const control = input.parentElement;
    expect(control).toHaveClass('h-11', 'w-full', 'min-w-0');
  });

  it('uses only its custom plus and minus buttons, without native number spinners', () => {
    render(<Harness />);
    const input = screen.getByRole('spinbutton', { name: 'Guests' });
    expect(input).toHaveClass('appearance-none', '[&::-webkit-inner-spin-button]:appearance-none', '[&::-webkit-outer-spin-button]:appearance-none');
    expect(screen.getByRole('button', { name: 'Decrease guests' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Increase guests' })).toBeInTheDocument();
  });
});
