import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyFlightSearch, type FlightSearchValues } from '../../lib/flights/search-query';
import { FlightSearchForm } from './flight-search-form';
import { airportsFixture } from './flight-search.fixture';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const renderForm = (values: Partial<FlightSearchValues> = {}, errors = {}) =>
  render(<FlightSearchForm airports={airportsFixture} values={{ ...emptyFlightSearch(), ...values }} errors={errors} />);

function pickAirport(label: string, text: string) {
  const input = screen.getByRole('combobox', { name: label });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

describe('flight search form (FLT-11, FLT-12(a), GEN-02, GEN-16)', () => {
  beforeEach(() => push.mockReset());

  it('finds airports by IATA code, airport name and city with the keyboard', () => {
    renderForm();
    const input = screen.getByRole('combobox', { name: 'From' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'heath' } });
    expect(screen.getByRole('option', { name: /London \(LHR\).*Heathrow Airport/ })).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'new york' } });
    expect(screen.getByRole('option', { name: /JFK/ })).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'cai' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input).toHaveValue('Cairo (CAI)');
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });

  it('navigates to the results with the criteria in the address', () => {
    renderForm();
    pickAirport('From', 'CAI');
    pickAirport('To', 'london');
    fireEvent.change(screen.getByLabelText('Departure date'), { target: { value: '2027-12-05' } });
    fireEvent.change(screen.getByLabelText('Passengers (seats)'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search flights' }));
    expect(push).toHaveBeenCalledWith('/flights/search?departureAirport=CAI&arrivalAirport=LHR&departureDate=2027-12-05&passengers=3');
  });

  it('labels the departure date as the local date at the chosen departure airport', () => {
    renderForm({ departureAirport: 'CAI' });
    expect(screen.getByText('Local date at CAI (Africa/Cairo).')).toBeInTheDocument();
  });

  it('uses the semantic WAYORA surface tokens for the search panel and trip-type controls', () => {
    renderForm();
    const form = screen.getByRole('form', { name: 'Flight search' });
    expect(form).toHaveClass('bg-surface', 'border-line');
    expect(form.className).not.toContain('dark:bg-zinc-900');
    expect(screen.getByLabelText('One-way')).toHaveClass('accent-brand');
  });

  it('blocks submission and shows field errors for missing fields and identical airports', () => {
    renderForm({ departureAirport: 'CAI', arrivalAirport: 'CAI', passengers: '0' });
    fireEvent.click(screen.getByRole('button', { name: 'Search flights' }));
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByText('The arrival airport must be different from the departure airport.')).toBeInTheDocument();
    expect(screen.getByText('Choose a departure date.')).toBeInTheDocument();
    expect(screen.getByText('Passengers must be a whole number of at least 1.')).toBeInTheDocument();
    expect(screen.getByLabelText('Departure date')).toHaveAttribute('aria-invalid', 'true');
  });

  it('switches to round trip and rejects a return before the departure', () => {
    renderForm({ departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2027-12-05', passengers: '1' });
    fireEvent.click(screen.getByLabelText('Round trip'));
    fireEvent.change(screen.getByLabelText('Return date'), { target: { value: '2027-12-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search flights' }));
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByText('The return date cannot be earlier than the departure date.')).toBeInTheDocument();
    expect(screen.getByText('Local date at LHR (Europe/London).')).toBeInTheDocument();
  });

  it('shows backend field errors on the matching fields (GEN-02)', () => {
    renderForm({ departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2020-01-01', passengers: '1' }, { departureDate: 'departureDate cannot be in the past (local date at CAI)' });
    expect(screen.getByText('departureDate cannot be in the past (local date at CAI)')).toBeInTheDocument();
  });

  it('a new search keeps active refinements but resets pages and the outbound choice', () => {
    renderForm({
      tripType: 'round-trip', departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2027-12-05', returnDate: '2027-12-09', passengers: '1',
      sort: 'price', cabinType: 'Economy', page: '3', returnPage: '2', outboundFlightId: 'f1', outboundCabinId: 'c1',
    });
    fireEvent.change(screen.getByLabelText('Passengers (seats)'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search flights' }));
    const url = new URL(push.mock.calls[0][0], 'http://x');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      tripType: 'round-trip', departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2027-12-05', returnDate: '2027-12-09', passengers: '2',
      cabinType: 'Economy', sort: 'price',
    });
  });

  it('explains that passenger types are not offered rather than faking them (FLT-12(b))', () => {
    renderForm();
    expect(screen.queryByLabelText(/infant/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Every passenger needs a seat; separate child and infant fares are not offered/)).toBeInTheDocument();
  });
});
