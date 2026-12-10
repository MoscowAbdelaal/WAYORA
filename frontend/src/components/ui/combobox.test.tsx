import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Combobox } from './combobox';

const options = [
  { value: 'cairo-id', label: 'Cairo, Egypt', description: 'cairo' },
  { value: 'berlin-id', label: 'Berlin, Germany', description: 'berlin' },
];

describe('Combobox', () => {
  it('uses the shared full-width control height and prevents grid overflow', () => {
    render(<Combobox id="city" label="City" value="" onChange={vi.fn()} options={options} />);
    const input = screen.getByRole('combobox', { name: 'City' }) as HTMLInputElement;
    expect(input).toHaveClass('h-11', 'w-full', 'min-w-0', 'text-sm');
    expect(input.parentElement?.parentElement).toHaveClass('w-full', 'min-w-0');
  });

  it('shows labels and submits the selected ID through its hidden field', () => {
    const onChange = vi.fn();
    const { rerender } = render(<Combobox id="city" label="City" name="cityId" value="" onChange={onChange} options={options} />);
    fireEvent.focus(screen.getByRole('combobox', { name: 'City' }));
    fireEvent.click(screen.getByRole('option', { name: /Cairo, Egypt/ }));
    expect(onChange).toHaveBeenCalledWith('cairo-id');
    rerender(<Combobox id="city" label="City" name="cityId" value="cairo-id" onChange={onChange} options={options} />);
    expect(screen.getByRole('combobox')).toHaveValue('Cairo, Egypt');
  });

  it('filters choices and supports arrow and Enter selection', () => {
    const onChange = vi.fn();
    render(<Combobox id="city" label="City" value="" onChange={onChange} options={options} />);
    const input = screen.getByRole('combobox', { name: 'City' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'ber' } });
    expect(screen.getByRole('option', { name: /Berlin/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Cairo/ })).not.toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('berlin-id');
  });

  it('opens a themed option panel and prevents selecting disabled choices', () => {
    const onChange = vi.fn();
    render(<Combobox id="city" label="City" value="" onChange={onChange} options={[
      ...options,
      { value: 'closed-id', label: 'Closed city', disabled: true, reason: 'Unavailable' },
    ]} />);
    const input = screen.getByRole('combobox', { name: 'City' }) as HTMLInputElement;
    fireEvent.focus(input);
    const list = screen.getByRole('listbox');
    expect(list.parentElement).toHaveClass('rounded-card', 'border-line', 'bg-surface');
    expect(list.parentElement).toHaveClass('shadow-[var(--shadow-menu)]');
    fireEvent.click(screen.getByRole('option', { name: /Closed city/ }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('requires an actual option selection instead of accepting arbitrary text', () => {
    const { container } = render(<form><Combobox id="city" label="City" name="cityId" required value="" onChange={vi.fn()} options={options} /></form>);
    const input = screen.getByRole('combobox', { name: 'City' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Not a listed city' } });
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input.checkValidity()).toBe(false);
    expect(input.validationMessage).toBe('Choose an option from the list.');
    expect(new FormData(container.querySelector('form')!).get('cityId')).toBe('');
  });

  it('keeps a selected required value valid while focused for searching', () => {
    render(<form><Combobox id="city" label="City" required value="berlin-id" onChange={vi.fn()} options={options} /></form>);
    const input = screen.getByRole('combobox', { name: 'City' }) as HTMLInputElement;
    fireEvent.focus(input);
    expect(input).toHaveValue('');
    expect(input.checkValidity()).toBe(true);
  });

  it('closes with Escape and exposes empty, loading, and retry error states', async () => {
    const onRetry = vi.fn();
    const { rerender } = render(<Combobox id="city" label="City" value="" onChange={vi.fn()} options={[]} />);
    const input = screen.getByRole('combobox', { name: 'City' }) as HTMLInputElement;
    fireEvent.focus(input);
    expect(screen.getByText('No options are available.')).toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'Escape' });
    await waitFor(() => expect(input).toHaveAttribute('aria-expanded', 'false'));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    rerender(<Combobox id="city" label="City" value="" onChange={vi.fn()} options={[]} loading />);
    fireEvent.focus(input);
    expect(screen.getByRole('status')).toHaveTextContent('Loading options…');
    rerender(<Combobox id="city" label="City" value="" onChange={vi.fn()} options={[]} loadError="Catalog unavailable" onRetry={onRetry} />);
    fireEvent.focus(input);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
