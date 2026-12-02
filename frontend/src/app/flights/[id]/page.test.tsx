import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flightDetailsFixture } from '../../../features/flights/flight-details.fixture';
import { getFlightDetails } from '../../../lib/api/flights';
import FlightDetailsPage from './page';

vi.mock('../../../lib/api/flights', () => ({ getFlightDetails: vi.fn() }));
vi.mock('next/server', () => ({ connection: vi.fn(async () => undefined) }));
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
  }),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('../../../components/auth/auth-provider', () => ({ useAuth: () => ({ user: null, loading: false }) }));

const loadFlight = vi.mocked(getFlightDetails);
const renderPage = async (id = '6712f8a64ed426807929a789') =>
  render(await FlightDetailsPage({ params: Promise.resolve({ id }) }));

describe('Flight details page (FLT-17)', () => {
  beforeEach(() => {
    loadFlight.mockReset();
  });

  describe('data state', () => {
    beforeEach(() => loadFlight.mockResolvedValue({ status: 'found', flight: flightDetailsFixture() }));

    it('loads the flight by its route id', async () => {
      await renderPage('abc 123');
      expect(loadFlight).toHaveBeenCalledWith('abc 123');
    });

    it('shows the airline, logo and flight number', async () => {
      await renderPage();
      expect(screen.getByRole('heading', { level: 1, name: 'Flight MS777' })).toBeInTheDocument();
      expect(screen.getByText('EgyptAir (MS)')).toBeInTheDocument();
      expect(screen.getByRole('img', { name: 'EgyptAir logo' })).toHaveAttribute('src', 'https://cdn.example.com/ms.png');
    });

    it('shows both airports with city and country, and local times labelled with their time zones', async () => {
      await renderPage();
      expect(screen.getByText('Cairo International Airport')).toBeInTheDocument();
      expect(screen.getByText('Cairo, Egypt')).toBeInTheDocument();
      expect(screen.getByText('Heathrow Airport')).toBeInTheDocument();
      expect(screen.getByText('London, United Kingdom')).toBeInTheDocument();
      // Local wall-clock times exactly as the API sent them, not re-converted to the viewer's zone.
      expect(screen.getByText('Thu, 5 Dec 2030, 12:00')).toHaveAttribute('dateTime', '2030-12-05T10:00:00.000Z');
      expect(screen.getByText('Thu, 5 Dec 2030, 15:15')).toBeInTheDocument();
      expect(screen.getByText('Local time at CAI (Africa/Cairo, UTC+02:00)')).toBeInTheDocument();
      expect(screen.getByText('Local time at LHR (Europe/London, UTC+00:00)')).toBeInTheDocument();
    });

    it('shows the duration from the API', async () => {
      await renderPage();
      expect(screen.getByText('5h 15m')).toBeInTheDocument();
    });

    it('lists every cabin with its price, remaining seats or sold-out state, and free baggage', async () => {
      await renderPage();
      const [economy, business] = screen.getAllByRole('listitem').filter((item) => /Economy|Business/.test(item.textContent ?? ''));
      expect(within(economy).getByText('Economy')).toBeInTheDocument();
      expect(within(economy).getByText('EGP 450.50')).toBeInTheDocument();
      expect(within(economy).getByText('7 seats remaining')).toBeInTheDocument();
      expect(within(economy).getByText('Free baggage: 1 bag, up to 23 kg per bag')).toBeInTheDocument();
      expect(within(business).getByText('EGP 1,200.00')).toBeInTheDocument();
      expect(within(business).getByText('Sold out')).toBeInTheDocument();
      expect(within(business).getByText('Free baggage: 2 bags, up to 32 kg per bag')).toBeInTheDocument();
    });

    it('shows the cancellation policy tiers in readable form', async () => {
      await renderPage();
      expect(screen.getByText('30 or more days before departure: 100% refund')).toBeInTheDocument();
      expect(screen.getByText('7 or more days before departure: 50% refund')).toBeInTheDocument();
      expect(screen.getByText('Less than 7 days before departure: no refund')).toBeInTheDocument();
    });
  });

  it('explains when the airline has no cancellation policy', async () => {
    loadFlight.mockResolvedValue({
      status: 'found',
      flight: flightDetailsFixture({ cancellationPolicy: { airlineId: 'a', configured: false, version: 0, tiers: [], updatedAt: null } }),
    });
    await renderPage();
    expect(screen.getByText('This airline has not set a cancellation policy, so cancellations are not refunded.')).toBeInTheDocument();
  });

  it('renders the not-found state for a 404 (unknown, invalid or hidden flight)', async () => {
    const { notFound } = await import('next/navigation');
    loadFlight.mockResolvedValue({ status: 'not-found' });
    await expect(renderPage('not-an-id')).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    expect(notFound).toHaveBeenCalled();
  });

  it('lets other failures reach the error boundary', async () => {
    loadFlight.mockRejectedValue({ statusCode: 503, message: 'Service Unavailable' });
    await expect(renderPage()).rejects.toMatchObject({ statusCode: 503 });
  });
});

describe('Flight details opened from search results (FLT-11, GEN-14)', () => {
  beforeEach(() => {
    loadFlight.mockReset();
    loadFlight.mockResolvedValue({ status: 'found', flight: flightDetailsFixture() });
  });
  const context = { departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2027-12-05', passengers: '2', sort: 'price', page: '2' };
  const renderWith = async (search: Record<string, string>) =>
    render(await FlightDetailsPage({ params: Promise.resolve({ id: 'f1' }), searchParams: Promise.resolve(search) }));

  it('returns to the exact results page with every criterion', async () => {
    await renderWith(context);
    const back = screen.getByRole('link', { name: '← Back to results' });
    expect(Object.fromEntries(new URL(back.getAttribute('href') ?? '', 'http://x').searchParams)).toEqual(context);
  });

  it('lets the traveler select an available cabin for booking, but not a sold-out one', async () => {
    await renderWith(context);
    expect(screen.getAllByRole('button', { name: /^Select: .* on MS777$/ }).length).toBe(flightDetailsFixture().cabins.filter((cabin) => !cabin.soldOut).length);
    expect(screen.getAllByRole('button')[0]).toHaveTextContent('Log in to select');
  });

  it('without search context links to a new search and offers no selection', async () => {
    await renderWith({});
    expect(screen.getByRole('link', { name: '← Search flights' })).toHaveAttribute('href', '/flights/search');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the flight status as Scheduled, the only status this public page can return (FLT-30)', async () => {
    await renderWith({});
    expect(screen.getByLabelText('Status: Scheduled')).toBeInTheDocument();
  });
});
