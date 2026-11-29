import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './client';
import * as api from './flight-management';

vi.mock('./client', () => ({ apiClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
const client = vi.mocked(apiClient);

describe('flight management API', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists and reads only the moderator\'s own flights, uncached, with page size left to the backend', async () => {
    await api.listMyFlights();
    await api.listMyFlights(3);
    await api.getMyFlight('a/b');
    expect(client.get).toHaveBeenNthCalledWith(1, '/flights/mine', undefined, { cache: 'no-store' });
    expect(client.get).toHaveBeenNthCalledWith(2, '/flights/mine', { page: 3 }, { cache: 'no-store' });
    expect(client.get).toHaveBeenNthCalledWith(3, '/flights/mine/a%2Fb', undefined, { cache: 'no-store' });
  });

  it('cancels with the explicit confirmation the backend requires', async () => {
    await api.cancelFlight('f1');
    expect(client.post).toHaveBeenCalledWith('/flights/f1/cancel', { confirmCancellation: true });
  });

  it('uses the documented write routes', async () => {
    await api.updateFlightSchedule('f1', { departureTime: '2030-12-05T12:00' });
    await api.updateCabin('f1', 'c1', { price: 1 });
    await api.addCabins('f1', []);
    await api.setCabinBaggageOverride('f1', 'c1', { extraBagPrice: 1, maxExtraBagsPerPassenger: 0 });
    await api.clearCabinBaggageOverride('f1', 'c1');
    await api.saveCancellationPolicy('a1', []);
    await api.saveAirlineBaggagePolicy('a1', { extraBagPrice: 1, maxExtraBagsPerPassenger: 0 });
    expect(client.patch).toHaveBeenCalledWith('/flights/f1', { departureTime: '2030-12-05T12:00' });
    expect(client.patch).toHaveBeenCalledWith('/flights/f1/cabins/c1', { price: 1 });
    expect(client.post).toHaveBeenCalledWith('/flights/f1/cabins', { cabins: [] });
    expect(client.put).toHaveBeenCalledWith('/flights/f1/cabins/c1/baggage-policy', { extraBagPrice: 1, maxExtraBagsPerPassenger: 0 });
    expect(client.delete).toHaveBeenCalledWith('/flights/f1/cabins/c1/baggage-policy');
    expect(client.put).toHaveBeenCalledWith('/airlines/a1/cancellation-policy', { tiers: [] });
    expect(client.put).toHaveBeenCalledWith('/airlines/a1/baggage-policy', { extraBagPrice: 1, maxExtraBagsPerPassenger: 0 });
  });

  it('never sends an airline id when creating a flight', async () => {
    const input = { flightNumber: 'MS1', departureAirport: 'CAI', arrivalAirport: 'LHR', departureTime: '2030-12-05T12:00', arrivalTime: '2030-12-05T15:00' };
    await api.createFlight(input);
    expect(client.post).toHaveBeenCalledWith('/flights', input);
  });
});
