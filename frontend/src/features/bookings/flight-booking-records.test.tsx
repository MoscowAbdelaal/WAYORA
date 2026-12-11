import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FlightBookingDetails, MyFlightBookings } from './flight-booking-records';
import { getFlightBooking, listFlightBookings, type FlightBookingRecord } from '../../lib/api/flight-bookings';

vi.mock('../../components/auth/protected-route', () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('../../lib/api/flight-bookings', () => ({
  cancelFlightBooking: vi.fn(),
  getFlightBooking: vi.fn(),
  listFlightBookings: vi.fn(),
  quoteFlightCancellation: vi.fn(),
}));

describe('flight booking list links', () => {
  beforeEach(() => {
    vi.mocked(listFlightBookings).mockResolvedValue({
      upcoming: [booking()],
      past: [],
      cancelled: [],
    });
  });

  it('uses the semantic brand token for booking titles in both themes', async () => {
    render(<MyFlightBookings />);
    const link = await screen.findByRole('link', { name: /CAI → LHR · ABCD2345/ });
    expect(link).toHaveClass('text-brand');
    expect(link).not.toHaveClass('text-blue-700');
  });

  it('preserves the server-provided booking order without a sort-direction control', async () => {
    const earlier = booking({ id: 'booking-earlier', bookingReference: 'EARLY234' });
    const later = booking({ id: 'booking-later', bookingReference: 'LATER234' });
    vi.mocked(listFlightBookings).mockResolvedValue({
      upcoming: [earlier, later],
      past: [],
      cancelled: [],
    });

    render(<MyFlightBookings />);

    const first = await screen.findByRole('link', { name: /EARLY234/ });
    const second = screen.getByRole('link', { name: /LATER234/ });
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: /sort/i })).not.toBeInTheDocument();
  });

  it('labels an expired flight reservation hold as a seat hold', async () => {
    vi.mocked(getFlightBooking).mockResolvedValue(booking({
      status: 'Pending Payment',
      holdExpiresAt: new Date(Date.now() - 1000).toISOString(),
    }));
    render(<FlightBookingDetails id="booking-1" />);
    expect(await screen.findByText('Your seat hold has expired.')).toBeInTheDocument();
    expect(screen.queryByText('Your room hold has expired.')).not.toBeInTheDocument();
  });
});

function booking(overrides: Partial<FlightBookingRecord> = {}): FlightBookingRecord {
  return {
    id: 'booking-1',
    bookingReference: 'ABCD2345',
    tripType: 'one-way',
    status: 'Confirmed',
    segments: [{
      direction: 'outbound',
      flight: {
        id: 'flight-1', flightNumber: 'WY101', airline: { name: 'WAYORA Air', code: 'WA' },
        departureAirport: 'CAI', arrivalAirport: 'LHR', departureTime: '2027-12-05T09:00:00.000Z',
        arrivalTime: '2027-12-05T13:00:00.000Z',
      },
      cabin: { id: 'cabin-1', type: 'Economy' },
    }],
    passengers: [],
    totalAmount: { value: 15000, currency: 'EGP' },
    createdAt: '2026-12-01T00:00:00.000Z',
    holdExpiresAt: null,
    ...overrides,
  };
}
