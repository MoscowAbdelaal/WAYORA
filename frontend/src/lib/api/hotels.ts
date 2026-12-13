import type { HotelSearchQuery } from '../hotels/search-query';
import { apiClient } from './client';
import type { ApiError } from '../../types/api';
import { apiFieldErrors } from './field-errors';
import type { DatedStayRooms, HotelDetails, HotelPublicReviewsPage, HotelSearchResponse } from '../../types/hotels';

export function hotelDetailsPath(hotelId: string, stay?: { checkIn?: string; checkOut?: string }): string {
  const path = `/hotels/${encodeURIComponent(hotelId)}`;
  const params = new URLSearchParams();
  if (stay?.checkIn) params.set('checkIn', stay.checkIn);
  if (stay?.checkOut) params.set('checkOut', stay.checkOut);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export type HotelDetailsResult =
  | { status: 'found'; hotel: HotelDetails; dateError?: string; dateFieldErrors?: Record<string, string> }
  | { status: 'not-found' };

export interface HotelStayQuery {
  checkIn?: string;
  checkOut?: string;
}

/**
 * Loads public hotel details (GET /api/hotels/:id). Never cached.
 * A 404 is the not-found state. Invalid stay dates keep the hotel on screen with the validation message.
 * Any other failure is thrown for the route error boundary.
 */
export async function getHotelDetails(hotelId: string, stay: HotelStayQuery = {}): Promise<HotelDetailsResult> {
  const path = `/hotels/${encodeURIComponent(hotelId)}`;
  const params = stayParams(stay);
  try {
    const hotel = await apiClient.get<HotelDetails>(path, params, { cache: 'no-store' });
    return { status: 'found', hotel };
  } catch (error) {
    const apiError = error as ApiError;
    if (apiError.statusCode === 404) return { status: 'not-found' };
    if (apiError.statusCode === 400 && (stay.checkIn || stay.checkOut)) {
      try {
        const hotel = await apiClient.get<HotelDetails>(path, undefined, { cache: 'no-store' });
        const fields = apiFieldErrors(apiError);
        const dateFieldErrors = Object.fromEntries(Object.entries(fields).filter(([field]) => field === 'checkIn' || field === 'checkOut'));
        return { status: 'found', hotel, dateError: errorText(apiError), ...(Object.keys(dateFieldErrors).length ? { dateFieldErrors } : {}) };
      } catch (retryError) {
        if ((retryError as ApiError).statusCode === 404) return { status: 'not-found' };
        throw retryError;
      }
    }
    throw error;
  }
}

function stayParams(stay: HotelStayQuery): Record<string, string> | undefined {
  const params: Record<string, string> = {};
  if (stay.checkIn) params.checkIn = stay.checkIn;
  if (stay.checkOut) params.checkOut = stay.checkOut;
  return Object.keys(params).length ? params : undefined;
}

function errorText(error: ApiError): string {
  return Array.isArray(error.message) ? error.message.join(' ') : error.message;
}

/** Public search. Prices and availability are whatever the API calculated for these exact dates. */
export function searchHotels(query: HotelSearchQuery): Promise<HotelSearchResponse> {
  return apiClient.get<HotelSearchResponse>('/hotels/search', { ...query }, { cache: 'no-store' });
}

/** Public paginated hotel reviews, newest first (HTL-24). */
export function listHotelReviews(hotelId: string, page = 1, limit = 10, signal?: AbortSignal) {
  return apiClient.get<HotelPublicReviewsPage>(
    `/hotels/${encodeURIComponent(hotelId)}/reviews`,
    { page: String(page), limit: String(limit) },
    signal ? { cache: 'no-store', signal } : { cache: 'no-store' },
  );
}

/** Save the assigned hotel's single public reply to a review (HTL-26). */
export function replyToHotelReview(reviewId: string, text: string) {
  return apiClient.post<{ reviewId: string; text: string; createdAt: string }>(
    `/reviews/${encodeURIComponent(reviewId)}/reply`,
    { text },
  );
}

/** Rooms that are free for every night of this stay. An empty list means none qualify. */
export function getAvailableRooms(hotelId: string, stay: { checkIn: string; checkOut: string }, signal?: AbortSignal): Promise<DatedStayRooms> {
  return apiClient.get<DatedStayRooms>(
    `/hotels/${encodeURIComponent(hotelId)}/rooms/available`,
    { checkIn: stay.checkIn, checkOut: stay.checkOut },
    signal ? { cache: 'no-store', signal } : { cache: 'no-store' },
  );
}
