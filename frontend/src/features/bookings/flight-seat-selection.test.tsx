import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FlightSeatSelection } from './flight-seat-selection';
import { selectFlightBookingSeat, type FlightBookingRecord } from '../../lib/api/flight-bookings';
import { getFlightSeatMap } from '../../lib/api/flights';

vi.mock('../../lib/api/flights', () => ({ getFlightSeatMap: vi.fn() }));
vi.mock('../../lib/api/flight-bookings', () => ({ selectFlightBookingSeat: vi.fn() }));

describe('FlightSeatSelection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getFlightSeatMap).mockImplementation(async (flightId) => seatMap(flightId));
    vi.mocked(selectFlightBookingSeat).mockImplementation(async (id, passengerId, seatId, direction) => ({ bookingId: id, passengerId, seatId, direction, flightId: direction === 'outbound' ? 'flight-out' : 'flight-return', cabinId: `cabin-${direction}` }));
  });

  it('loads the booking cabin, assigns a seat, and exposes the saved selection', async () => {
    const onChanged = vi.fn();
    render(<FlightSeatSelection booking={booking()} onChanged={onChanged} />);

    fireEvent.click(await screen.findByRole('button', { name: '1A, available' }));

    await waitFor(() => expect(selectFlightBookingSeat).toHaveBeenCalledWith('booking-1', 'passenger-1', '1A', 'outbound'));
    expect(await screen.findByText('Seat 1A saved for the outbound flight.')).toBeInTheDocument();
    expect(screen.getByText('Current seat:').parentElement).toHaveTextContent('1A');
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it('loads and saves a separate return seat for the selected passenger', async () => {
    render(<FlightSeatSelection booking={booking({ tripType: 'round-trip', segments: [segment('outbound', 'flight-out', 'cabin-out'), segment('return', 'flight-return', 'cabin-return')] })} onChanged={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Return flight' }));
    fireEvent.click(await screen.findByRole('button', { name: '1A, available' }));

    await waitFor(() => expect(getFlightSeatMap).toHaveBeenLastCalledWith('flight-return', expect.any(AbortSignal)));
    await waitFor(() => expect(selectFlightBookingSeat).toHaveBeenCalledWith('booking-1', 'passenger-1', '1A', 'return'));
  });

  it('does not let a passenger choose a seat shown as unavailable', async () => {
    vi.mocked(getFlightSeatMap).mockResolvedValue(seatMap('flight-out', false));
    render(<FlightSeatSelection booking={booking()} onChanged={vi.fn()} />);

    expect(await screen.findByRole('button', { name: '1A, unavailable' })).toBeDisabled();
    expect(selectFlightBookingSeat).not.toHaveBeenCalled();
  });

  it('offers only future segments and no picker after every segment has departed', async () => {
    const roundTrip = booking({ tripType: 'round-trip', segments: [
      { ...segment('outbound', 'flight-out', 'cabin-out'), flight: { ...segment('outbound', 'flight-out', 'cabin-out').flight, departureTime: '2020-01-01T10:00:00.000Z' } },
      segment('return', 'flight-return', 'cabin-return'),
    ] });
    const { rerender } = render(<FlightSeatSelection booking={roundTrip} onChanged={vi.fn()} />);
    await waitFor(() => expect(getFlightSeatMap).toHaveBeenCalledWith('flight-return', expect.any(AbortSignal)));
    expect(screen.queryByRole('button', { name: 'Outbound flight' })).not.toBeInTheDocument();

    rerender(<FlightSeatSelection booking={{ ...booking(), segments: [{ ...segment('outbound', 'flight-out', 'cabin-out'), flight: { ...segment('outbound', 'flight-out', 'cabin-out').flight, departureTime: '2020-01-01T10:00:00.000Z' } }] }} onChanged={vi.fn()} />);
    expect(screen.queryByRole('heading', { name: 'Choose seats' })).not.toBeInTheDocument();
  });
});

function segment(direction: 'outbound' | 'return', flightId: string, cabinId: string) {
  return { direction, flight: { id: flightId, flightNumber: direction === 'outbound' ? 'WY101' : 'WY102', airline: { name: 'Wayora Air', code: 'WA' }, departureAirport: 'CAI', arrivalAirport: 'LHR', departureTime: '2030-12-01T10:00:00.000Z', arrivalTime: '2030-12-01T13:00:00.000Z' }, cabin: { id: cabinId, type: 'Economy' } } as const;
}

function booking(overrides: Partial<FlightBookingRecord> = {}): FlightBookingRecord {
  return { id: 'booking-1', bookingReference: 'ABC12345', tripType: 'one-way', status: 'Confirmed', segments: [segment('outbound', 'flight-out', 'cabin-out')], passengers: [{ id: 'passenger-1', firstName: 'Amira', lastName: 'Hassan', email: 'amira@example.test', extraBags: 0 }], totalAmount: { value: 10000, currency: 'EGP' }, createdAt: '2030-01-01T00:00:00.000Z', holdExpiresAt: null, ...overrides };
}

function seatMap(flightId: string, available = true) {
  const direction = flightId === 'flight-return' ? 'return' : 'outbound';
  return { flightId, cabins: [{ cabinId: `cabin-${direction}`, type: 'Economy' as const, seatLetters: ['A', 'B', 'C', 'D', 'E', 'F'], rows: 1, seats: ['A', 'B'].map((letter, index) => ({ seatId: `1${letter}`, row: 1, letter, available: index === 0 ? available : true })) }] };
}
