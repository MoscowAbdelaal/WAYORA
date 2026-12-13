import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './client';
import { listFavourites, removeFavourite, saveFavourite } from './favourites';

vi.mock('./client', () => ({ apiClient: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));

describe('favourites API', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists saved items without caching', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ items: [] });
    await listFavourites();
    expect(apiClient.get).toHaveBeenCalledWith('/favourites', undefined, { cache: 'no-store' });
  });

  it('saves and removes the correct resource type', async () => {
    vi.mocked(apiClient.post).mockResolvedValue({});
    vi.mocked(apiClient.delete).mockResolvedValue({ removed: true });
    await saveFavourite('hotel', 'hotel-id');
    await removeFavourite('itinerary', 'trip-id');
    expect(apiClient.post).toHaveBeenCalledWith('/favourites/hotels/hotel-id');
    expect(apiClient.delete).toHaveBeenCalledWith('/favourites/itineraries/trip-id');
  });
});
