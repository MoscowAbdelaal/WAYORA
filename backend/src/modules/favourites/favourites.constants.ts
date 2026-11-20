export const HOTEL_FAVOURITES_RESOURCE = 'HOTEL_FAVOURITES_RESOURCE';
export const ITINERARY_FAVOURITES_RESOURCE = 'ITINERARY_FAVOURITES_RESOURCE';

export type FavouriteItemType = 'hotel' | 'itinerary';

/**
 * Resource adapters must return an item only when the current user is allowed
 * to view it. For itineraries this includes public visibility or ownership.
 */
export interface FavouriteResourceAdapter {
  findVisibleById(userId: string, itemId: string): Promise<Record<string, unknown> | null>;
}
