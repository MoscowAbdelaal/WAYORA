import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hotelDetailsFixture } from '../../features/hotels/hotel-details.fixture';
import { apiClient } from './client';
import { getHotelDetails, hotelDetailsPath, listHotelReviews, replyToHotelReview } from './hotels';

vi.mock('./client', () => ({ apiClient: { get: vi.fn(), post: vi.fn() } }));
const get = vi.mocked(apiClient.get);
const post = vi.mocked(apiClient.post);

describe('hotel details API (HTL-02)', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
  });

  it('fetches the hotel and stay dates without caching', async () => {
    const hotel = hotelDetailsFixture();
    get.mockResolvedValue(hotel);

    await expect(getHotelDetails('abc/1', { checkIn: '2026-12-01', checkOut: '2026-12-04' })).resolves.toEqual({
      status: 'found',
      hotel,
    });
    expect(get).toHaveBeenCalledWith(
      '/hotels/abc%2F1',
      { checkIn: '2026-12-01', checkOut: '2026-12-04' },
      { cache: 'no-store' },
    );
  });

  it('maps a 404 to not-found', async () => {
    get.mockRejectedValue({ statusCode: 404, message: 'Hotel not found' });
    await expect(getHotelDetails('missing')).resolves.toEqual({ status: 'not-found' });
  });

  it('keeps the hotel when the stay dates are invalid', async () => {
    const hotel = hotelDetailsFixture();
    get.mockRejectedValueOnce({ statusCode: 400, message: ['checkOut must be after checkIn'] });
    get.mockResolvedValueOnce(hotel);

    await expect(getHotelDetails('hotel-1', { checkIn: '2026-12-04', checkOut: '2026-12-01' })).resolves.toEqual({
      status: 'found',
      hotel,
      dateError: 'checkOut must be after checkIn',
    });
    expect(get).toHaveBeenLastCalledWith('/hotels/hotel-1', undefined, { cache: 'no-store' });
  });

  it('preserves structured invalid stay dates for inline field messages', async () => {
    const hotel = hotelDetailsFixture();
    get.mockRejectedValueOnce({
      statusCode: 400,
      message: 'Validation failed',
      errors: [{ field: 'checkOut', messages: ['Check-out must be after check-in.'] }],
    });
    get.mockResolvedValueOnce(hotel);

    await expect(getHotelDetails('hotel-1', { checkIn: '2026-12-04', checkOut: '2026-12-01' })).resolves.toEqual({
      status: 'found', hotel, dateError: 'Validation failed', dateFieldErrors: { checkOut: 'Check-out must be after check-in.' },
    });
  });

  it('rethrows a server failure', async () => {
    const error = { statusCode: 503, message: 'Service Unavailable' };
    get.mockRejectedValue(error);
    await expect(getHotelDetails('hotel-1')).rejects.toEqual(error);
  });

  it('builds the details path', () => {
    expect(hotelDetailsPath('hotel-1')).toBe('/hotels/hotel-1');
    expect(hotelDetailsPath('hotel-1', { checkIn: '2026-12-01', checkOut: '2026-12-04' })).toBe(
      '/hotels/hotel-1?checkIn=2026-12-01&checkOut=2026-12-04',
    );
  });

  it('requests a page of public hotel reviews without caching', async () => {
    const result = { averageRating: 4.5, reviewCount: 12, items: [], total: 12, page: 2, limit: 10, totalPages: 2 };
    get.mockResolvedValue(result);
    await expect(listHotelReviews('abc/1', 2, 10)).resolves.toEqual(result);
    expect(get).toHaveBeenCalledWith('/hotels/abc%2F1/reviews', { page: '2', limit: '10' }, { cache: 'no-store' });
  });

  it('posts a reply to the existing review reply endpoint', async () => {
    const response = { reviewId: 'review/1', text: 'Thank you', createdAt: '2026-12-03T00:00:00.000Z' };
    post.mockResolvedValue(response);

    await expect(replyToHotelReview('review/1', 'Thank you')).resolves.toEqual(response);
    expect(post).toHaveBeenCalledWith('/reviews/review%2F1/reply', { text: 'Thank you' });
  });
});
