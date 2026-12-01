import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyFlightSearch, type FlightSearchValues } from '../../lib/flights/search-query';
import { SearchRefinements } from './search-refinements';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const criteria: FlightSearchValues = { ...emptyFlightSearch(), departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: '2', page: '3' };
const renderPanel = (values: Partial<FlightSearchValues> = {}) =>
  render(<SearchRefinements values={{ ...criteria, ...values }} errors={{}} currency="EGP" />);
const params = () => Object.fromEntries(new URL(push.mock.calls[0][0], 'http://x').searchParams);

describe('filters and sorting (FLT-12(c), FLT-15)', () => {
  beforeEach(() => push.mockReset());

  it('reports a minimum above the maximum before calling the backend', () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText('Minimum price'), { target: { value: '90000' } });
    fireEvent.change(screen.getByLabelText('Maximum price'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByText('The maximum price must not be lower than the minimum price.')).toBeInTheDocument();
  });

  it('applies an inclusive price range and keeps every search criterion, back on page 1', () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText('Minimum price'), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText('Maximum price'), { target: { value: '1000' } });
    expect(screen.getByText('= EGP 10.00 per passenger', { selector: '#flight-refine-maxPrice-hint' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(params()).toEqual({ departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: '2', minPrice: '1000', maxPrice: '1000' });
  });

  it.each([
    ['price', 'Price'],
    ['duration', 'Duration'],
    ['departureTime', 'Departure time'],
  ])('offers sorting by %s in both directions', (value, label) => {
    renderPanel();
    expect(screen.getByLabelText('Order')).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value } });
    expect(screen.getByRole('option', { name: label })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Order'), { target: { value: 'desc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(params()).toMatchObject({ sort: value, order: 'desc', departureAirport: 'CAI', passengers: '2' });
  });

  it('offers exactly the backend sort options', () => {
    renderPanel();
    const options = Array.from((screen.getByLabelText('Sort by') as HTMLSelectElement).options).map((option) => option.value);
    expect(options).toEqual(['', 'price', 'duration', 'departureTime']);
  });

  it('filters by cabin class', () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText('Cabin class'), { target: { value: 'Premium Economy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(params()).toMatchObject({ cabinType: 'Premium Economy' });
  });

  it('clears every refinement but keeps the criteria', () => {
    renderPanel({ cabinType: 'First', minPrice: '1', sort: 'price', order: 'asc' });
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(params()).toEqual({ departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: '2' });
  });
});
