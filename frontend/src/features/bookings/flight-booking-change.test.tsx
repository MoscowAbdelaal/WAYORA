import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FlightBookingChange } from './flight-booking-change';
import { changeFlightBooking } from '../../lib/api/flight-bookings';
import { verifyFlightBookingChange } from '../../lib/api/flight-bookings';
import { getFlightDetails, searchFlights } from '../../lib/api/flights';
import type { FlightBookingRecord } from '../../lib/api/flight-bookings';

vi.mock('../../lib/api/flights', () => ({
  getFlightDetails: vi.fn(),
  searchFlights: vi.fn(),
  isRoundTripResponse: (result: { tripType?: string }) => result.tripType === 'round-trip',
}));
vi.mock('../../lib/api/flight-bookings', () => ({ changeFlightBooking: vi.fn(), verifyFlightBookingChange: vi.fn() }));
vi.mock('./stripe-card-payment', () => ({ StripeCardPayment: ({ clientSecret, onResult }: { clientSecret: string; onResult: (error?: string) => void }) => <div><span>Embedded card form</span><span data-testid="client-secret">{clientSecret}</span><button onClick={() => onResult()}>Mock secure payment</button></div> }));

describe('FlightBookingChange', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it('searches matching same-route, same-cabin options and submits an idempotent fare change', async () => {
    vi.mocked(getFlightDetails).mockResolvedValue({ status: 'found', flight: { cabins: [{ cabinId: 'old-cabin', price: 10000 }] } as never });
    vi.mocked(searchFlights).mockResolvedValue({ items: [{ flightId: 'new-flight', flightNumber: 'WY202', airline: { name: 'WAYORA Air' }, departureAirport: 'CAI', arrivalAirport: 'LHR', departureTime: '2027-12-06T09:00:00Z', departureLocalTime: '2027-12-06T11:00', cabins: [{ cabinId: 'new-cabin', type: 'Economy', currency: 'EGP', price: 10000, availableSeats: 2 }] }], total: 1 } as never);
    vi.mocked(changeFlightBooking).mockResolvedValue({ id: 'change-1', bookingId: 'booking-1', status: 'Applied', amountDifference: 0, currency: 'EGP', checkoutUrl: null, clientSecret: null });
    const onChanged = vi.fn();
    render(<FlightBookingChange booking={booking()} timeZones={{ CAI: 'Africa/Cairo' }} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find matching flights' }));
    fireEvent.click(await screen.findByRole('radio'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Request flight change' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Request flight change' }));
    expect(await screen.findByRole('heading', { name: 'Flight changed' })).toBeInTheDocument();
    expect(changeFlightBooking).toHaveBeenCalledWith('booking-1', 'new-flight', 'new-cabin', expect.any(String), 'outbound');
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it('changes only the selected return segment of a round-trip booking', async () => {
    vi.mocked(getFlightDetails).mockResolvedValue({ status: 'found', flight: { cabins: [{ cabinId: 'return-cabin', price: 10000 }] } as never });
    vi.mocked(searchFlights).mockResolvedValue({ items: [{ flightId: 'new-return-flight', flightNumber: 'WY203', airline: { name: 'WAYORA Air' }, departureAirport: 'LHR', arrivalAirport: 'CAI', departureTime: '2027-12-07T09:00:00Z', departureLocalTime: '2027-12-07T11:00', cabins: [{ cabinId: 'new-return-cabin', type: 'Economy', currency: 'EGP', price: 9000, availableSeats: 2 }] }], total: 1 } as never);
    vi.mocked(changeFlightBooking).mockResolvedValue({ id: 'change-2', bookingId: 'booking-1', status: 'Applied', amountDifference: -1000, currency: 'EGP', checkoutUrl: null, clientSecret: null });
    render(<FlightBookingChange booking={booking({ tripType: 'round-trip', segments: [
      booking().segments[0],
      { direction: 'return', flight: { id: 'return-flight', flightNumber: 'WY102', airline: { name: 'WAYORA Air', code: 'WA' }, departureAirport: 'LHR', arrivalAirport: 'CAI', departureTime: '2027-12-06T09:00:00Z', arrivalTime: '2027-12-06T13:00:00Z' }, cabin: { id: 'return-cabin', type: 'Economy' } },
    ], seats: 1, passengers: [...booking().passengers, { id: 'passenger-2', firstName: 'Omar', lastName: 'Hassan', email: 'omar@example.test', extraBags: 0 }] })} timeZones={{ CAI: 'Africa/Cairo', LHR: 'Europe/London' }} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('Return flight'));
    fireEvent.click(screen.getByRole('button', { name: 'Find matching flights' }));
    expect(searchFlights).toHaveBeenCalledWith(expect.objectContaining({ tripType: 'one-way', departureAirport: 'LHR', arrivalAirport: 'CAI', passengers: 1 }));
    fireEvent.click(await screen.findByRole('radio', { name: /WY203/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Request flight change' })).toBeEnabled());
    expect(screen.getByText(/Fare difference:.*10\.00 refund requested\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Request flight change' }));
    expect(await screen.findByRole('heading', { name: 'Flight changed' })).toBeInTheDocument();
    expect(changeFlightBooking).toHaveBeenCalledWith('booking-1', 'new-return-flight', 'new-return-cabin', expect.any(String), 'return');
  });

  it('shows the embedded WAYORA card form when a fare difference is due and verifies it in place', async () => {
    vi.mocked(getFlightDetails).mockResolvedValue({ status: 'found', flight: { cabins: [{ cabinId: 'old-cabin', price: 10000 }] } as never });
    vi.mocked(searchFlights).mockResolvedValue({ items: [{ flightId: 'new-flight', flightNumber: 'WY202', airline: { name: 'WAYORA Air' }, departureAirport: 'CAI', arrivalAirport: 'LHR', departureTime: '2027-12-06T09:00:00Z', departureLocalTime: '2027-12-06T11:00', cabins: [{ cabinId: 'new-cabin', type: 'Economy', currency: 'EGP', price: 12000, availableSeats: 2 }] }], total: 1 } as never);
    vi.mocked(changeFlightBooking).mockResolvedValue({ id: 'change-3', bookingId: 'booking-1', status: 'Pending Payment', amountDifference: 2000, currency: 'EGP', checkoutUrl: null, clientSecret: 'pi_change_secret' });
    vi.mocked(verifyFlightBookingChange).mockResolvedValue({ id: 'change-3', bookingId: 'booking-1', status: 'Applied', amountDifference: 2000, currency: 'EGP', checkoutUrl: null, clientSecret: null });
    const onChanged = vi.fn();
    render(<FlightBookingChange booking={booking()} timeZones={{ CAI: 'Africa/Cairo' }} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find matching flights' }));
    fireEvent.click(await screen.findByRole('radio'));
    fireEvent.click(await screen.findByRole('button', { name: 'Request flight change' }));
    expect(await screen.findByText('Embedded card form')).toBeInTheDocument();
    expect(screen.getByTestId('client-secret')).toHaveTextContent('pi_change_secret');
    fireEvent.click(screen.getByRole('button', { name: 'Mock secure payment' }));
    await waitFor(() => expect(verifyFlightBookingChange).toHaveBeenCalledWith('booking-1', 'change-3'));
    expect(await screen.findByRole('heading', { name: 'Flight changed' })).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledOnce();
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
