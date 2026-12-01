import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flightDetailsFixture } from '../../../features/flights/flight-details.fixture';
import { getFlightDetails } from '../../../lib/api/flights';
import RoundTripDetailsPage from './page';

vi.mock('../../../lib/api/flights', () => ({ getFlightDetails: vi.fn() }));
vi.mock('next/server', () => ({ connection: vi.fn(async () => undefined) }));
vi.mock('next/navigation', () => ({ notFound: vi.fn(() => { throw new Error('NEXT_HTTP_ERROR_FALLBACK;404'); }) }));
const load = vi.mocked(getFlightDetails);
const renderPage = async (params: Record<string, string>) => render(await RoundTripDetailsPage({ searchParams: Promise.resolve(params) }));

describe('round-trip details (FLT-12(a), FLT-17)', () => {
  beforeEach(() => load.mockReset());

  it('shows both segments and returns to the results', async () => {
    load.mockImplementation(async (id) => ({ status: 'found', flight: { ...flightDetailsFixture(), flightId: id, flightNumber: id === 'out' ? 'MS777' : 'MS780' } }));
    await renderPage({ outboundFlightId: 'out', returnFlightId: 'ret', tripType: 'round-trip', departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', returnDate: '2030-12-09', passengers: '1' });
    expect(load).toHaveBeenCalledWith('out');
    expect(load).toHaveBeenCalledWith('ret');
    expect(screen.getByText('Outbound flight')).toBeInTheDocument();
    expect(screen.getByText('Return flight')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Flight MS780' })).toBeInTheDocument();
    const back = screen.getByRole('link', { name: '← Back to results' }).getAttribute('href') ?? '';
    expect(back).toContain('tripType=round-trip');
    expect(back).not.toContain('returnFlightId');
  });

  it('is not found when either flight is unavailable', async () => {
    load.mockResolvedValueOnce({ status: 'found', flight: flightDetailsFixture() }).mockResolvedValueOnce({ status: 'not-found' });
    await expect(renderPage({ outboundFlightId: 'out', returnFlightId: 'gone' })).rejects.toThrow('404');
  });
});
