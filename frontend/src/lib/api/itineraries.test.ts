import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './client';
import { itineraryApi } from './itineraries';

vi.mock('./client', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const get = vi.mocked(apiClient.get);
const post = vi.mocked(apiClient.post);
const patch = vi.mocked(apiClient.patch);
const remove = vi.mocked(apiClient.delete);

describe('itinerary API (M2-UI-05)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists the authenticated user itineraries with pagination', async () => {
    get.mockResolvedValue({ items: [], total: 0, page: 2, limit: 10, totalPages: 0 });
    await itineraryApi.list(2, 10);
    expect(get).toHaveBeenCalledWith('/itineraries', { page: 2, limit: 10 }, { cache: 'no-store' });
  });

  it('creates a private itinerary using the backend create contract', async () => {
    post.mockResolvedValue({ _id: 'trip-1' });
    const input = { title: 'Egypt', countries: ['EG'], startDate: '2026-12-01' };
    await itineraryApi.create(input);
    expect(post).toHaveBeenCalledWith('/itineraries', input);
  });

  it('sends explicit confirmation when deleting an itinerary day', async () => {
    remove.mockResolvedValue({});
    await itineraryApi.deleteDay('trip-1', 'day-1');
    expect(remove).toHaveBeenCalledWith('/itineraries/trip-1/days/day-1', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: true }),
    });
  });

  it('reorders a day using the stable day ID and one-based position', async () => {
    patch.mockResolvedValue({});
    await itineraryApi.reorderDay('trip-1', 'day-2', 1);
    expect(patch).toHaveBeenCalledWith('/itineraries/trip-1/days/reorder', { dayId: 'day-2', position: 1 });
  });

  it('reorders an activity within its day using stable IDs and a one-based position', async () => {
    patch.mockResolvedValue([]);
    await itineraryApi.reorderActivity('trip-1', 'day-2', 'activity-3', 1);
    expect(patch).toHaveBeenCalledWith(
      '/itineraries/trip-1/days/day-2/activities/reorder',
      { activityId: 'activity-3', position: 1 },
    );
  });

  it('keeps public discovery filters in the query string contract', async () => {
    get.mockResolvedValue({ items: [], total: 0, page: 1, limit: 10, totalPages: 0 });
    const params = { page: 1, limit: 10, keyword: 'Cairo', country: 'EG', minDuration: 2 };
    await itineraryApi.publicSearch(params);
    expect(get).toHaveBeenCalledWith('/itineraries/public/search', params, { cache: 'no-store' });
  });

  it('uses the public-only detail route and authenticated clone route', async () => {
    get.mockResolvedValue({});
    post.mockResolvedValue({});
    await itineraryApi.publicDetail('public-1');
    await itineraryApi.clone('public-1');
    expect(get).toHaveBeenCalledWith('/itineraries/public/public-1', undefined, { cache: 'no-store' });
    expect(post).toHaveBeenCalledWith('/itineraries/public-1/clone');
  });
});
