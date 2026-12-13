import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FavouritesView } from './favourites-view';

const { list, remove } = vi.hoisted(() => ({ list: vi.fn(), remove: vi.fn() }));
vi.mock('../../components/auth/protected-route', () => ({ ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('../../lib/api/favourites', () => ({ listFavourites: list, removeFavourite: remove }));

describe('FavouritesView', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows saved hotel and itinerary links and removes an item', async () => {
    list.mockResolvedValue({ items: [
      { id: 'fav1', type: 'hotel', itemId: 'hotel1', savedAt: '2026-12-01T00:00:00Z', item: { name: 'Nile Stay', city: { name: 'Cairo' }, country: { name: 'Egypt' } } },
      { id: 'fav2', type: 'itinerary', itemId: 'trip1', savedAt: '2026-12-02T00:00:00Z', item: { title: 'Cairo Weekend', numberOfDays: 2, countries: [{ name: 'Egypt' }] } },
    ] });
    remove.mockResolvedValue({ removed: true });
    render(<FavouritesView />);
    const detailLinks = await screen.findAllByRole('link', { name: 'View details' });
    expect(detailLinks.map((link) => link.getAttribute('href'))).toEqual(['/hotels/hotel1', '/itineraries/explore/trip1']);
    expect(screen.getByText('Cairo Weekend')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
    expect(remove).toHaveBeenCalledWith('hotel', 'hotel1');
  });

  it('shows a useful empty state', async () => {
    list.mockResolvedValue({ items: [] });
    render(<FavouritesView />);
    expect(await screen.findByText('No favourites yet')).toBeInTheDocument();
  });
});
