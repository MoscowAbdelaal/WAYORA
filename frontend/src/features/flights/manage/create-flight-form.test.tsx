import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFlight } from '../../../lib/api/flight-management';
import { listAirports } from '../../../lib/api/flights';
import { airportsFixture } from '../flight-search.fixture';
import { CreateFlightForm } from './create-flight-form';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/flights/manage/new' }));
vi.mock('../../../lib/api/flight-management', () => ({ createFlight: vi.fn() }));
vi.mock('../../../lib/api/flights', () => ({ listAirports: vi.fn() }));
const create = vi.mocked(createFlight);

function pick(label: string, code: string) {
  const input = screen.getByRole('combobox', { name: label });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: code } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

async function fillValid() {
  fireEvent.change(await screen.findByLabelText('Flight number'), { target: { value: 'ms985' } });
  pick('Departure airport', 'CAI');
  pick('Arrival airport', 'LHR');
  fireEvent.change(screen.getByLabelText('Departure (local time at departure airport)'), { target: { value: '2030-12-05T12:00' } });
  fireEvent.change(screen.getByLabelText('Arrival (local time at arrival airport)'), { target: { value: '2030-12-05T15:00' } });
}

describe('create flight (FLT-03, GEN-02)', () => {
  beforeEach(() => {
    vi.mocked(listAirports).mockResolvedValue(airportsFixture);
    create.mockReset();
    push.mockReset();
  });

  it('labels each time as local to its airport and shows the time zone', async () => {
    render(<CreateFlightForm />);
    await fillValid();
    expect(screen.getByText('Time zone: Africa/Cairo (CAI). Must be in the future.')).toBeInTheDocument();
    expect(screen.getByText('Time zone: Europe/London (LHR). Must be after the departure in UTC.')).toBeInTheDocument();
  });

  it('requires both airports and prevents choosing a destination in the origin city', async () => {
    render(<CreateFlightForm />);
    await screen.findByRole('combobox', { name: 'Departure airport' });
    pick('Departure airport', 'CAI');
    const arrival = screen.getByRole('combobox', { name: 'Arrival airport' });
    fireEvent.focus(arrival);
    fireEvent.change(arrival, { target: { value: 'Cairo' } });
    expect(screen.getByRole('option', { name: /Cairo \(CAI\)/ })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.keyDown(arrival, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Create flight' }));
    expect(create).not.toHaveBeenCalled();
    expect(screen.getByText('Enter the flight number.')).toBeInTheDocument();
    expect(screen.getByText('Choose the arrival airport.')).toBeInTheDocument();
    expect(screen.getByText('Enter the local departure date and time.')).toBeInTheDocument();
  });

  it('creates the flight without an airline id and opens it', async () => {
    create.mockResolvedValue({ id: 'new-1' } as Awaited<ReturnType<typeof createFlight>>);
    render(<CreateFlightForm />);
    await fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Create flight' }));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/flights/manage/new-1?created=1'));
    expect(create).toHaveBeenCalledWith({ flightNumber: 'MS985', departureAirport: 'CAI', arrivalAirport: 'LHR', departureTime: '2030-12-05T12:00', arrivalTime: '2030-12-05T15:00' });
    expect(create.mock.calls[0][0]).not.toHaveProperty('airlineId');
  });

  it.each([
    [409, 'flightNumber', 'Your airline already has this flight number departing on 2030-12-05 (departure airport local date)', 'Flight number'],
    [400, 'arrivalTime', 'arrivalTime must be later than departureTime (compared in UTC)', 'Arrival (local time at arrival airport)'],
    [400, 'departureTime', 'departureTime must be in the future', 'Departure (local time at departure airport)'],
  ])('shows the backend %s error on the %s field', async (statusCode, field, message, label) => {
    create.mockRejectedValue({ statusCode, message: [message], errors: [{ field, messages: [message] }] });
    render(<CreateFlightForm />);
    await fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Create flight' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText(label)).toHaveAttribute('aria-invalid', 'true');
    expect(push).not.toHaveBeenCalled();
  });

  it('shows access denied when the airline is deactivated (403)', async () => {
    create.mockRejectedValue({ statusCode: 403, message: 'Your airline has been deactivated and cannot create flights' });
    render(<CreateFlightForm />);
    await fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Create flight' }));
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeInTheDocument();
  });
});
