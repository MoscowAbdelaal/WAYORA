import { apiClient } from './client';
import type { HotelDetails } from '../../types/hotels';
import type { PublicItineraryDetail } from '../../types/itineraries';

type FavouriteMetadata = {
  id: string;
  itemId: string;
  savedAt: string;
};
export type FavouriteItem = (FavouriteMetadata & { type: 'hotel'; item: HotelDetails }) | (FavouriteMetadata & { type: 'itinerary'; item: PublicItineraryDetail });

export const listFavourites = () => apiClient.get<{ items: FavouriteItem[] }>('/favourites', undefined, { cache: 'no-store' });
export const saveFavourite = (type: FavouriteItem['type'], id: string) => apiClient.post<FavouriteItem>(`/favourites/${type === 'hotel' ? 'hotels' : 'itineraries'}/${encodeURIComponent(id)}`);
export const removeFavourite = (type: FavouriteItem['type'], id: string) => apiClient.delete<{ removed: true }>(`/favourites/${type === 'hotel' ? 'hotels' : 'itineraries'}/${encodeURIComponent(id)}`);
