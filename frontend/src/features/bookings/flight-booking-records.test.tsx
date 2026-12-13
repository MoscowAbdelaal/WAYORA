import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FlightBookingDetails, MyFlightBookings } from './flight-booking-records';
import { downloadFlightETicket, getFlightBooking, listFlightBookings, verifyFlightBookingChange, type FlightBookingRecord } from '../../lib/api/flight-bookings';

vi.mock('../../components/auth/protected-route', () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('../../lib/api/flight-bookings', () => ({
  cancelFlightBooking: vi.fn(),
  changeFlightBooking: vi.fn(),
  downloadFlightETicket: vi.fn(),
  getFlightBooking: vi.fn(),
  listFlightBookings: vi.fn(),
  quoteFlightCancellation: vi.fn(),
  verifyFlightBookingChange: vi.fn(),
}));
vi.mock('../../lib/api/flights', () => ({
  getFlightSeatMap: vi.fn().mockResolvedValue({ flightId: 'flight-1', cabins: [{ cabinId: 'cabin-1', type: 'Economy', seatLetters: ['A', 'B', 'C', 'D', 'E', 'F'], rows: 1, seats: [{ seatId: '1A', row: 1, letter: 'A', available: true }] }] }),
  listAirports: vi.fn().mockResolvedValue([
    { iata_code: 'CAI', time_zone: 'Africa/Cairo' },
    { iata_code: 'LHR', time_zone: 'Europe/London' },
  ]),
  getFlightDetails: vi.fn().mockResolvedValue({ status: 'not-found' }),
  searchFlights: vi.fn(),
  isRoundTripResponse: (result: { tripType?: string }) => result.tripType === 'round-trip',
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

  it('shows flight number, passenger names, cabin, date, and status in the booking list', async () => {
    render(<MyFlightBookings />);

    await screen.findByRole('link', { name: /CAI → LHR · ABCD2345/ });
    expect(screen.getByText('WY101 · WAYORA Air')).toBeInTheDocument();
    expect(screen.getByText(/Passengers: Amira Hassan/)).toBeInTheDocument();
    expect(screen.getByText('Cabin: Economy')).toBeInTheDocument();
    expect(screen.getByText(/2027/)).toBeInTheDocument();
    expect(screen.getByText(/CAI local time/)).toBeInTheDocument();
    expect(screen.getByText(/11:00 EET.*Africa\/Cairo/)).toBeInTheDocument();
    expect(screen.getByText('Confirmed')).toBeInTheDocument();
  });

  it('paginates the grouped flight history in ten-item pages without losing or duplicating records', async () => {
    const upcoming = Array.from({ length: 12 }, (_, index) => booking({ id: `upcoming-${index + 1}`, bookingReference: `UP${index + 1}` }));
    const past = Array.from({ length: 7 }, (_, index) => booking({ id: `past-${index + 1}`, bookingReference: `PA${index + 1}` }));
    const cancelled = Array.from({ length: 4 }, (_, index) => booking({ id: `cancelled-${index + 1}`, bookingReference: `CA${index + 1}` }));
    vi.mocked(listFlightBookings).mockResolvedValue({ upcoming, past, cancelled });

    render(<MyFlightBookings />);

    const pagination = await screen.findByRole('navigation', { name: 'Pagination for flight bookings' });
    expect(pagination).toHaveTextContent('Page 1 of 3');
    expect(pagination).toHaveTextContent('23 flight bookings');
    expect(screen.getAllByRole('link').filter((link) => /UP\d+/.test(link.textContent ?? ''))).toHaveLength(10);
    expect(screen.queryByRole('link', { name: /UP11/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(pagination).toHaveTextContent('Page 2 of 3');
    expect(screen.getAllByRole('link').filter((link) => /UP\d+|PA\d+|CA\d+/.test(link.textContent ?? ''))).toHaveLength(10);
    expect(screen.getByRole('link', { name: /UP11/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /PA7/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /CA1/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(pagination).toHaveTextContent('Page 3 of 3');
    expect(screen.getAllByRole('link').filter((link) => /UP\d+|PA\d+|CA\d+/.test(link.textContent ?? ''))).toHaveLength(3);
    expect(screen.getByRole('link', { name: /CA4/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('labels an expired flight reservation hold as a seat hold', async () => {
    vi.mocked(getFlightBooking).mockResolvedValue(booking({
      status: 'Pending Payment',
      holdExpiresAt: new Date(Date.now() - 1000).toISOString(),
    }));
    render(<FlightBookingDetails id="booking-1" />);
    expect(await screen.findByText('Your seat hold has expired.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Choose seats' })).not.toBeInTheDocument();
    expect(screen.queryByText('Your room hold has expired.')).not.toBeInTheDocument();
  });

  it('offers a PDF e-ticket only after payment and starts a download', async () => {
    vi.mocked(getFlightBooking).mockResolvedValue(booking());
    vi.mocked(downloadFlightETicket).mockResolvedValue(new Blob(['%PDF-1.4']));
    const originalCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    const originalRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    const createObjectURL = vi.fn(() => 'blob:ticket');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    render(<FlightBookingDetails id="booking-1" />);
    await screen.findByText('Booking reference');
    expect(await screen.findByText(/Departure:.*CAI local time/)).toBeInTheDocument();
    expect(screen.getByText(/Arrival:.*LHR local time/)).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Download e-ticket (PDF)' });
    expect(button).toBeInTheDocument();
    button.click();
    await vi.waitFor(() => expect(downloadFlightETicket).toHaveBeenCalledWith('booking-1'));
    expect(createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    expect(revokeObjectURL).not.toHaveBeenCalled();
    window.setTimeout(() => undefined, 0);
    if (originalCreate) Object.defineProperty(URL, 'createObjectURL', originalCreate);
    else Reflect.deleteProperty(URL, 'createObjectURL');
    if (originalRevoke) Object.defineProperty(URL, 'revokeObjectURL', originalRevoke);
    else Reflect.deleteProperty(URL, 'revokeObjectURL');
    click.mockRestore();
  });

  it('does not offer an e-ticket for a pending payment booking', async () => {
    vi.mocked(getFlightBooking).mockResolvedValue(booking({ status: 'Pending Payment' }));
    render(<FlightBookingDetails id="booking-1" />);
    await screen.findByText('Booking reference');
    expect(screen.queryByRole('button', { name: 'Download e-ticket (PDF)' })).not.toBeInTheDocument();
  });

  it('verifies a hosted flight-change checkout return and refreshes booking details', async () => {
    const changeId = '507f1f77bcf86cd799439099';
    window.history.replaceState({}, '', `/flight-bookings/booking-1?flightChange=${changeId}`);
    vi.mocked(getFlightBooking).mockResolvedValue(booking());
    let resolveVerification!: (value: Awaited<ReturnType<typeof verifyFlightBookingChange>>) => void;
    vi.mocked(verifyFlightBookingChange).mockReturnValue(new Promise((resolve) => { resolveVerification = resolve; }));
    render(<FlightBookingDetails id="booking-1" />);
    await screen.findByText('Booking reference');
    const bookingCallsBeforeVerification = vi.mocked(getFlightBooking).mock.calls.length;
    await vi.waitFor(() => expect(verifyFlightBookingChange).toHaveBeenCalledWith('booking-1', changeId));
    resolveVerification({
      id: changeId, bookingId: 'booking-1', status: 'Applied', amountDifference: 2000,
      currency: 'EGP', checkoutUrl: null, clientSecret: null,
    });
    expect(await screen.findByText('Payment confirmed. Your replacement flight is now booked.')).toBeInTheDocument();
    await vi.waitFor(() => expect(vi.mocked(getFlightBooking).mock.calls.length).toBeGreaterThan(bookingCallsBeforeVerification));
    expect(window.location.search).toBe('');
    window.history.replaceState({}, '', '/');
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
    passengers: [{ id: 'passenger-1', firstName: 'Amira', lastName: 'Hassan', email: 'amira@example.test', extraBags: 0 }],
    totalAmount: { value: 15000, currency: 'EGP' },
    createdAt: '2026-12-01T00:00:00.000Z',
    holdExpiresAt: null,
    ...overrides,
  };
}
