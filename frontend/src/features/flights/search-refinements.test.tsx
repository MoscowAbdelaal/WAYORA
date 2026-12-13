import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyFlightSearch, type FlightSearchValues } from '../../lib/flights/search-query';
import { SearchRefinements } from './search-refinements';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const criteria: FlightSearchValues = { ...emptyFlightSearch(), departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2027-12-05', passengers: '2', page: '3' };
const renderPanel = (values: Partial<FlightSearchValues> = {}, currency: string | null = 'EGP') =>
  render(<SearchRefinements values={{ ...criteria, ...values }} errors={{}} currency={currency ?? undefined} />);
const params = () => Object.fromEntries(new URL(push.mock.calls[0][0], 'http://x').searchParams);

describe('filters and sorting (FLT-12(c), FLT-15)', () => {
  beforeEach(() => push.mockReset());

  it('reports a minimum above the maximum before calling the backend', () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText('Minimum price (EGP)'), { target: { value: '900' } });
    fireEvent.change(screen.getByLabelText('Maximum price (EGP)'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByText('The maximum price must not be lower than the minimum price.')).toBeInTheDocument();
  });

  it('applies an inclusive price range and keeps every search criterion, back on page 1', () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText('Minimum price (EGP)'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Maximum price (EGP)'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(params()).toEqual({ departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2027-12-05', passengers: '2', minPrice: '1000', maxPrice: '1000' });
    expect(push).toHaveBeenCalledWith(expect.any(String), { scroll: false });
  });

  it('shows existing API minor-unit filters as ordinary currency amounts and converts entered amounts at submit', () => {
    renderPanel({ minPrice: '15000', maxPrice: '20000' });
    expect(screen.getByLabelText('Minimum price (EGP)')).toHaveValue(150);
    expect(screen.getByLabelText('Maximum price (EGP)')).toHaveValue(200);
    expect(screen.getAllByText(/150 means 150 EGP/)).toHaveLength(2);

    fireEvent.change(screen.getByLabelText('Minimum price (EGP)'), { target: { value: '150' } });
    fireEvent.change(screen.getByLabelText('Maximum price (EGP)'), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(params()).toMatchObject({ minPrice: '15000', maxPrice: '15000' });
  });

  it('rejects precision finer than the currency supports before navigating', () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText('Minimum price (EGP)'), { target: { value: '150.001' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByText('Enter an amount in EGP with no more than 2 decimal places.')).toBeInTheDocument();
  });

  it('does not expose or submit a minor-unit value before the platform currency is known', () => {
    renderPanel({ minPrice: '15000' }, null);
    expect(screen.getByLabelText('Minimum price')).toBeDisabled();
    expect(screen.getAllByText('Search flights first to load the platform currency.')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByText('Search flights first to load the platform currency, or clear the price filters.')).toBeInTheDocument();
  });

  it.each([
    ['price', 'Price'],
    ['duration', 'Duration'],
    ['departureTime', 'Departure time'],
  ])('offers sorting by %s in both directions', (value, label) => {
    renderPanel();
    expect(screen.getByLabelText('Order')).toBeDisabled();
    pick('Sort by', label);
    pick('Order', 'Descending');
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(params()).toMatchObject({ sort: value, order: 'desc', departureAirport: 'CAI', passengers: '2' });
  });

  it('offers exactly the backend sort options', () => {
    renderPanel();
    fireEvent.focus(screen.getByLabelText('Sort by'));
    expect(screen.getByRole('listbox', { name: 'Sort by choices' }).querySelectorAll('[role="option"]')).toHaveLength(4);
    expect(screen.getByRole('option', { name: 'Default (earliest departure)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Price' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Duration' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Departure time' })).toBeInTheDocument();
  });

  it('uses aligned responsive columns and a clear action footer', () => {
    renderPanel({ cabinType: 'Economy', minPrice: '1000', sort: 'price' });
    const form = screen.getByRole('form', { name: 'Filter and sort flights' });
    const grid = form.querySelector('.grid');
    expect(grid).toHaveClass('items-start', 'sm:grid-cols-2', 'xl:grid-cols-3', '2xl:grid-cols-5');

    const apply = screen.getByRole('button', { name: 'Apply' });
    const clear = screen.getByRole('button', { name: 'Clear filters' });
    expect(apply.parentElement).toHaveClass('w-full', 'justify-end', 'sm:w-auto');
    expect(clear.parentElement).toBe(apply.parentElement);
    expect(apply.parentElement?.parentElement).toHaveClass('sm:items-center', 'sm:justify-between');
  });

  it('filters by cabin class', () => {
    renderPanel();
    pick('Cabin class', 'Premium Economy');
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(params()).toMatchObject({ cabinType: 'Premium Economy' });
  });

  it('clears every refinement but keeps the criteria', () => {
    renderPanel({ cabinType: 'First', minPrice: '1', sort: 'price', order: 'asc' });
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(params()).toEqual({ departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2027-12-05', passengers: '2' });
    expect(push).toHaveBeenCalledWith(expect.any(String), { scroll: false });
  });
});

function pick(label: string, choice: string) {
  const input = screen.getByLabelText(label);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: choice } });
  fireEvent.keyDown(input, { key: 'Enter' });
}
