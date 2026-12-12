import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addCabins,
  cancelFlight,
  clearCabinBaggageOverride,
  getMyFlight,
  setCabinBaggageOverride,
  updateCabin,
  updateFlightSchedule,
} from '../../../lib/api/flight-management';
import { FlightEditor } from './flight-editor';
import { managedFlightFixture } from './managed-flight.fixture';
import { airportsFixture } from '../flight-search.fixture';
import { listAirports } from '../../../lib/api/flights';

vi.mock('next/navigation', () => ({ usePathname: () => '/flights/manage/f1' }));
vi.mock('../../../lib/api/flight-management', () => ({
  getMyFlight: vi.fn(),
  updateFlightSchedule: vi.fn(),
  updateCabin: vi.fn(),
  addCabins: vi.fn(),
  setCabinBaggageOverride: vi.fn(),
  clearCabinBaggageOverride: vi.fn(),
  cancelFlight: vi.fn(),
}));
vi.mock('../../../lib/api/flights', () => ({ listAirports: vi.fn() }));
const load = vi.mocked(getMyFlight);

async function open(flight = managedFlightFixture()) {
  load.mockResolvedValue(flight);
  render(<FlightEditor flightId={flight.id} />);
  await screen.findByRole('heading', { level: 1, name: `Flight ${flight.flightNumber}` });
}

describe('flight editor (FLT-04, FLT-05, FLT-08, FLT-30)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listAirports).mockResolvedValue(airportsFixture);
  });

  it('keeps internal requirement identifiers out of rendered flight editor copy', async () => {
    await open();
    expect(screen.getByText('Extra baggage')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Add a cabin' })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\b[A-Z]{2,5}-\d{2,3}\b/);
  });

  it('shows a not-found state for another airline\'s or an unknown flight (404)', async () => {
    load.mockRejectedValue({ statusCode: 404, message: 'Flight not found' });
    render(<FlightEditor flightId="other" />);
    expect(await screen.findByRole('heading', { name: 'Flight not found' })).toBeInTheDocument();
  });

  it('prefills local times, shows route selectors and warns about booking and passenger effects', async () => {
    await open();
    expect(screen.getByLabelText('Departure (local time at CAI)')).toHaveValue('2030-12-05T12:00');
    expect(screen.getByLabelText('Arrival (local time at LHR)')).toHaveValue('2030-12-05T15:00');
    expect(await screen.findByRole('combobox', { name: 'Departure airport' })).toHaveValue('Cairo (CAI)');
    expect(screen.getByRole('combobox', { name: 'Arrival airport' })).toHaveValue('London (LHR)');
    expect(screen.getByText(/Airports can be changed only before the first booking/)).toBeInTheDocument();
    expect(screen.getByText(/sends an in-app notification to every passenger with a Confirmed booking/)).toBeInTheDocument();
  });

  it('sends both local schedule values when a route airport changes', async () => {
    vi.mocked(updateFlightSchedule).mockResolvedValue({ flight: {} as never, notifications: { sent: 0, failed: 0, skippedReason: 'Schedule unchanged' } });
    await open();
    const departurePicker = await screen.findByRole('combobox', { name: 'Departure airport' });
    fireEvent.focus(departurePicker);
    fireEvent.change(departurePicker, { target: { value: 'JFK' } });
    fireEvent.click(await screen.findByRole('option', { name: /New York \(JFK\)/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save schedule' }));
    await waitFor(() => expect(updateFlightSchedule).toHaveBeenCalledWith('f1', {
      departureAirport: 'JFK', departureTime: '2030-12-05T12:00', arrivalTime: '2030-12-05T15:00',
    }));
  });

  it('sends only the changed time and reports the notifications', async () => {
    vi.mocked(updateFlightSchedule).mockResolvedValue({ flight: {} as never, notifications: { sent: 3, failed: 0 } });
    await open();
    fireEvent.change(screen.getByLabelText('Arrival (local time at LHR)'), { target: { value: '2030-12-05T16:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save schedule' }));
    expect(await screen.findByText('3 passengers were notified.')).toBeInTheDocument();
    expect(updateFlightSchedule).toHaveBeenCalledWith('f1', { arrivalTime: '2030-12-05T16:00' });
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });

  it('shows the backend error on the time field', async () => {
    vi.mocked(updateFlightSchedule).mockRejectedValue({ statusCode: 400, errors: [{ field: 'departureTime', messages: ['departureTime must be in the future'] }] });
    await open();
    fireEvent.change(screen.getByLabelText('Departure (local time at CAI)'), { target: { value: '2020-01-01T10:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save schedule' }));
    expect(await screen.findByText('departureTime must be in the future')).toBeInTheDocument();
  });

  it('says that price changes do not affect existing bookings and shows the booked + held floor', async () => {
    await open();
    const cabin = screen.getByRole('region', { name: 'Economy cabin' });
    expect(within(cabin).getByText('4 booked · 1 held · 5 free · 1 free bag up to 23 kg')).toBeInTheDocument();
    expect(within(cabin).getByText('Cannot go below 5 (booked + held).')).toBeInTheDocument();
    expect(within(cabin).getByText('= EGP 450.50. Existing bookings keep their price.')).toBeInTheDocument();
  });

  it('shows the backend 409 when seats are reduced below booked plus held, with a refresh', async () => {
    vi.mocked(updateCabin).mockRejectedValue({ statusCode: 409, message: 'totalSeats cannot be lower than the 5 seats already booked or held' });
    await open();
    fireEvent.change(screen.getByLabelText('Total seats'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Economy' }));
    expect(await screen.findByRole('heading', { name: 'The flight changed since you loaded it' })).toBeInTheDocument();
    expect(screen.getByText(/totalSeats cannot be lower than the 5 seats already booked or held/)).toBeInTheDocument();
    expect(updateCabin).toHaveBeenCalledWith('f1', 'c-eco', { totalSeats: 3 });
    fireEvent.click(screen.getByRole('button', { name: 'Refresh flight' }));
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });

  it('sends a new price only and confirms it applies to new bookings', async () => {
    vi.mocked(updateCabin).mockResolvedValue({ flightId: 'f1', cabin: managedFlightFixture().cabins[0] });
    await open();
    fireEvent.change(within(screen.getByRole('region', { name: 'Economy cabin' })).getByLabelText('Price per seat'), { target: { value: '50000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Economy' }));
    expect(await screen.findByText('The new price applies to new bookings only.')).toBeInTheDocument();
    expect(updateCabin).toHaveBeenCalledWith('f1', 'c-eco', { price: 50000 });
  });

  it('adds a missing cabin category (FLT-04)', async () => {
    vi.mocked(addCabins).mockResolvedValue({ flightId: 'f1', cabins: [] });
    await open();
    const form = screen.getByRole('form', { name: 'Add a cabin' });
    expect(within(form).queryByRole('option', { name: 'Economy' })).not.toBeInTheDocument();
    const category = within(form).getByRole('combobox', { name: 'Category' });
    fireEvent.focus(category);
    fireEvent.change(category, { target: { value: 'Business' } });
    fireEvent.keyDown(category, { key: 'Enter' });
    fireEvent.change(within(form).getByLabelText('Seats'), { target: { value: '8' } });
    fireEvent.change(within(form).getByLabelText('Price per seat'), { target: { value: '120000' } });
    fireEvent.change(within(form).getByLabelText('Free bags'), { target: { value: '2' } });
    fireEvent.change(within(form).getByLabelText('Max kg per bag'), { target: { value: '32' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add cabin' }));
    expect(await screen.findByText('Business added')).toBeInTheDocument();
    expect(addCabins).toHaveBeenCalledWith('f1', [{ type: 'Business', totalSeats: 8, price: 120000, freeBaggageAllowance: 2, maxBaggageWeightKg: 32 }]);
  });

  it('maps nested backend cabin errors to the add-cabin fields', async () => {
    vi.mocked(addCabins).mockRejectedValue({ statusCode: 400, errors: [{ field: 'cabins.0.price', messages: ['price must be greater than zero'] }] });
    await open();
    const form = screen.getByRole('form', { name: 'Add a cabin' });
    ['Seats', 'Price per seat', 'Free bags', 'Max kg per bag'].forEach((label) => fireEvent.change(within(form).getByLabelText(label), { target: { value: '1' } }));
    fireEvent.click(within(form).getByRole('button', { name: 'Add cabin' }));
    expect(await within(form).findByText('price must be greater than zero')).toBeInTheDocument();
  });

  it('shows the extra-baggage rules in force and saves a cabin override (FLT-08)', async () => {
    vi.mocked(setCabinBaggageOverride).mockResolvedValue({});
    await open();
    expect(screen.getByText('Airline default: EGP 250.00 per extra bag, up to 2 per passenger.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Price per extra bag'), { target: { value: '10000' } });
    fireEvent.change(screen.getByLabelText('Maximum extra bags per passenger'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save override' }));
    expect(await screen.findByText('Extra-baggage override saved')).toBeInTheDocument();
    expect(setCabinBaggageOverride).toHaveBeenCalledWith('f1', 'c-eco', { extraBagPrice: 10000, maxExtraBagsPerPassenger: 3 });
  });

  it('asks for confirmation before removing a cabin override', async () => {
    vi.mocked(clearCabinBaggageOverride).mockResolvedValue({});
    const flight = managedFlightFixture();
    flight.cabins[0].extraBaggage = { source: 'cabin', extraBagPrice: 10000, currency: 'EGP', maxExtraBagsPerPassenger: 3 };
    await open(flight);
    fireEvent.click(screen.getByRole('button', { name: 'Remove override' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Remove the Economy extra-baggage override?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm action' }));
    expect(await screen.findByText('Override removed')).toBeInTheDocument();
    expect(clearCabinBaggageOverride).toHaveBeenCalledWith('f1', 'c-eco');
  });

  it.each(['Cancelled', 'Departed'] as const)('makes a %s flight read-only and explains why', async (status) => {
    await open(managedFlightFixture({ status }));
    expect(screen.getByRole('heading', { name: `This flight is ${status}` })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save schedule' })).toBeDisabled();
    expect(screen.getByLabelText('Total seats')).toBeDisabled();
    expect(screen.queryByRole('form', { name: 'Add a cabin' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancel flight/ })).not.toBeInTheDocument();
    expect(screen.getByText(`Only Scheduled flights can be cancelled. This flight is ${status}.`)).toBeInTheDocument();
    expect(cancelFlight).not.toHaveBeenCalled();
  });

  it('tells the moderator to add cabins to a new flight', async () => {
    load.mockResolvedValue(managedFlightFixture({ cabins: [] }));
    render(<FlightEditor flightId="f1" created />);
    expect(await screen.findByRole('heading', { name: 'Flight created' })).toBeInTheDocument();
    expect(screen.getByText(/has no cabins yet, so travelers cannot find or book it/)).toBeInTheDocument();
  });

  it('stacks fields on mobile and uses columns from small screens up', async () => {
    await open();
    const schedule = screen.getByLabelText('Departure (local time at CAI)').closest('.grid');
    expect(schedule).toHaveClass('grid', 'sm:grid-cols-2');
    expect(schedule?.className).not.toMatch(/(^|\s)grid-cols-2/);
  });
});
