import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FlightBookingChange } from './flight-booking-change';
import { changeFlightBooking } from '../../lib/api/flight-bookings';
import { getFlightDetails, searchFlights } from '../../lib/api/flights';
import type { FlightBookingRecord } from '../../lib/api/flight-bookings';

vi.mock('@stripe/react-stripe-js', () => ({
  Elements: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PaymentElement: () => <div>Card details</div>,
  useElements: () => ({}),
  useStripe: () => null,
}));
vi.mock('@stripe/stripe-js', () => ({ loadStripe: vi.fn(() => Promise.resolve(null)) }));
vi.mock('../../lib/api/flights', () => ({
  getFlightDetails: vi.fn(),
  searchFlights: vi.fn(),
  isRoundTripResponse: (result: { tripType?: string }) => result.tripType === 'round-trip',
}));
vi.mock('../../lib/api/flight-bookings', () => ({ changeFlightBooking: vi.fn() }));

describe('FlightBookingChange', () => {
  beforeEach(() => vi.clearAllMocks());

  it('searches matching same-route, same-cabin options and submits an idempotent fare change', async () => {
    vi.mocked(getFlightDetails).mockResolvedValue({ status: 'found', flight: { cabins: [{ cabinId: 'old-cabin', price: 10000 }] } as never });
    vi.mocked(searchFlights).mockResolvedValue({ items: [{ flightId: 'new-flight', flightNumber: 'WY202', airline: { name: 'WAYORA Air' }, departureAirport: 'CAI', arrivalAirport: 'LHR', departureTime: '2027-12-06T09:00:00Z', departureLocalTime: '2027-12-06T11:00', cabins: [{ cabinId: 'new-cabin', type: 'Economy', currency: 'EGP', price: 10000, availableSeats: 2 }] }], total: 1 } as never);
    vi.mocked(changeFlightBooking).mockResolvedValue({ id: 'change-1', bookingId: 'booking-1', status: 'Applied', amountDifference: 0, currency: 'EGP', clientSecret: null });
    const onChanged = vi.fn();
    render(<FlightBookingChange booking={booking()} timeZones={{ CAI: 'Africa/Cairo' }} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find matching flights' }));
    fireEvent.click(await screen.findByRole('radio'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Request flight change' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Request flight change' }));
    expect(await screen.findByRole('heading', { name: 'Flight changed' })).toBeInTheDocument();
    expect(changeFlightBooking).toHaveBeenCalledWith('booking-1', 'new-flight', 'new-cabin', expect.any(String));
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it('explains that round-trip booking changes are not supported by the current API', () => {
    render(<FlightBookingChange booking={booking({ tripType: 'round-trip' })} timeZones={{ CAI: 'Africa/Cairo' }} onChanged={vi.fn()} />);
    expect(screen.getByText(/not available for round-trip bookings yet/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Find matching flights' })).not.toBeInTheDocument();
  });
});

function booking(overrides: Partial<FlightBookingRecord> = {}): FlightBookingRecord {
  return {
    id: 'booking-1', bookingReference: 'WYA12345', tripType: 'one-way', status: 'Confirmed',
    segments: [{ direction: 'outbound', flight: { id: 'old-flight', flightNumber: 'WY101', airline: { name: 'WAYORA Air', code: 'WA' }, departureAirport: 'CAI', arrivalAirport: 'LHR', departureTime: '2027-12-05T09:00:00Z', arrivalTime: '2027-12-05T13:00:00Z' }, cabin: { id: 'old-cabin', type: 'Economy' } }],
    passengers: [{ id: 'passenger-1', firstName: 'Amina', lastName: 'Hassan', email: 'amina@example.test', extraBags: 0 }],
    totalAmount: { value: 10000, currency: 'EGP' }, createdAt: '2026-12-01T00:00:00Z', holdExpiresAt: null,
    ...overrides,
  };
}
