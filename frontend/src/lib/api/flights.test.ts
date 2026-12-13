import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flightDetailsFixture } from '../../features/flights/flight-details.fixture';
import { apiClient } from './client';
import { flightDetailsPath, getFlightDetails, getFlightSeatMap, isRoundTripResponse, listAirports, searchFlights } from './flights';
import { airportsFixture, oneWayResponseFixture, roundTripResponseFixture } from '../../features/flights/flight-search.fixture';

vi.mock('./client', () => ({ apiClient: { get: vi.fn() } }));
const get = vi.mocked(apiClient.get);

describe('flight details API (FLT-17)', () => {
  beforeEach(() => {
    get.mockReset();
  });

  it('fetches GET /flights/:id without caching and returns the flight', async () => {
    const flight = flightDetailsFixture();
    get.mockResolvedValue(flight);

    await expect(getFlightDetails('abc/1')).resolves.toEqual({ status: 'found', flight });
    expect(get).toHaveBeenCalledWith('/flights/abc%2F1', undefined, { cache: 'no-store' });
  });

  it('maps a 404 to not-found', async () => {
    get.mockRejectedValue({ statusCode: 404, message: 'Flight not found' });
    await expect(getFlightDetails('x')).resolves.toEqual({ status: 'not-found' });
  });

  it.each([
    ['a server error', { statusCode: 503, message: 'Service Unavailable' }],
    ['a network error', { statusCode: 0, message: 'Network error or backend unreachable' }],
  ])('rethrows %s', async (_label, error) => {
    get.mockRejectedValue(error);
    await expect(getFlightDetails('x')).rejects.toEqual(error);
  });

  it('builds the details page path for search result links', () => {
    expect(flightDetailsPath('6712f8a64ed426807929a789')).toBe('/flights/6712f8a64ed426807929a789');
  });

  it('loads current seat availability without caching', async () => {
    const seatMap = { flightId: 'f1', cabins: [] };
    get.mockResolvedValue(seatMap);
    await expect(getFlightSeatMap('f/1')).resolves.toEqual(seatMap);
    expect(get).toHaveBeenCalledWith('/flights/f%2F1/seats', undefined, { cache: 'no-store' });
  });
});

describe('airports and search API (FLT-02, FLT-11)', () => {
  beforeEach(() => {
    get.mockReset();
  });

  it('loads the airport list', async () => {
    get.mockResolvedValue({ airports: airportsFixture });
    await expect(listAirports()).resolves.toEqual(airportsFixture);
    expect(get).toHaveBeenCalledWith('/airports', undefined, { next: { revalidate: 3600 } });
  });

  it('sends only the set search parameters, never cached, without overriding the page size', async () => {
    get.mockResolvedValue(oneWayResponseFixture());
    await searchFlights({ tripType: 'one-way', departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: 2, sort: 'duration' });
    expect(get).toHaveBeenCalledWith(
      '/flights/search',
      { tripType: 'one-way', departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: 2, sort: 'duration' },
      { cache: 'no-store' },
    );
  });

  it('tells round-trip responses apart', () => {
    expect(isRoundTripResponse(roundTripResponseFixture())).toBe(true);
    expect(isRoundTripResponse(oneWayResponseFixture())).toBe(false);
  });
});
