import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), postFormData: vi.fn() }));
vi.mock('./client', () => ({ apiClient: api }));

import { addItineraryDay, cloneItinerary, deleteItineraryDay, reorderItineraryActivity, reorderItineraryDay, searchItineraryFlights, searchItineraryHotels, searchPublicItineraries } from './itineraries';

describe('itinerary API integration', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends the explicit day-delete confirmation in a backward-compatible DELETE body', async () => {
    await deleteItineraryDay('trip/id', 'day id');
    expect(api.delete).toHaveBeenCalledWith('/itineraries/trip%2Fid/days/day%20id', { body: '{"confirm":true}' });
  });

  it('searches hotels through the selected itinerary city group without accepting client date overrides', async () => {
    await searchItineraryHotels('trip/id', { groupStartDayId: 'day-1', guests: 2, rooms: 1 });
    expect(api.get).toHaveBeenCalledWith('/itineraries/trip%2Fid/hotels', {
      groupStartDayId: 'day-1', guests: 2, rooms: 1,
    }, { cache: 'no-store' });
  });

  it('searches itinerary flights without accepting a client-selected destination', async () => {
    await searchItineraryFlights('trip/id', {
      tripType: 'round-trip', departureAirport: 'LHR', passengers: 2,
      departureDate: '2030-12-05', returnDate: '2030-12-07', page: 2, returnPage: 3,
    });
    expect(api.get).toHaveBeenCalledWith('/itineraries/trip%2Fid/flights', {
      tripType: 'round-trip', departureAirport: 'LHR', passengers: 2,
      departureDate: '2030-12-05', returnDate: '2030-12-07', page: 2, returnPage: 3,
    }, { cache: 'no-store' });
  });

  it('uses server-controlled one-based positions for day and activity order', async () => {
    await reorderItineraryDay('trip-1', 'day-1', 2);
    await reorderItineraryActivity('trip-1', 'day-1', 'activity-1', 3);
    expect(api.patch).toHaveBeenNthCalledWith(1, '/itineraries/trip-1/days/reorder', { dayId: 'day-1', position: 2 });
    expect(api.patch).toHaveBeenNthCalledWith(2, '/itineraries/trip-1/activities/reorder', { dayId: 'day-1', activityId: 'activity-1', position: 3 });
  });

  it('encodes public search filters and disables caching', async () => {
    await searchPublicItineraries({ page: 2, limit: 10, keyword: 'Cairo', country: 'EG', cityId: 'cairo', minDuration: 2, maxDuration: 5 });
    expect(api.get).toHaveBeenCalledWith('/itineraries/public/search', { page: 2, limit: 10, keyword: 'Cairo', country: 'EG', cityId: 'cairo', minDuration: 2, maxDuration: 5 }, { cache: 'no-store' });
  });

  it('uses the authenticated clone route and leaves the clone response authoritative', async () => {
    await cloneItinerary('public-id');
    expect(api.post).toHaveBeenCalledWith('/itineraries/public-id/clone');
  });

  it('posts city IDs rather than display labels when adding a day', async () => {
    await addItineraryDay('trip-1', { cityId: 'cairo', notes: 'Morning museum' });
    expect(api.post).toHaveBeenCalledWith('/itineraries/trip-1/days', { cityId: 'cairo', notes: 'Morning museum' });
  });
});
