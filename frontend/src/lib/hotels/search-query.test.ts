import { describe, expect, it } from 'vitest';
import { hotelReservationHref, hotelSearchHref, parseHotelSearch } from './search-query';

const stay = { cityId: 'cairo', checkIn: '2030-06-01', checkOut: '2030-06-04', guests: '2' };

describe('hotel search query', () => {
  it('leaves a blank visit as an unsubmitted form', () => {
    const parsed = parseHotelSearch({});
    expect(parsed.attempted).toBe(false);
    expect(parsed.ready).toBe(false);
    expect(parsed.errors).toEqual({});
  });

  it('requires a destination, ordered dates, and at least one guest', () => {
    const parsed = parseHotelSearch({ checkIn: '2030-06-04', checkOut: '2030-06-01', guests: '0' });
    expect(parsed.ready).toBe(false);
    expect(parsed.errors.destination).toMatch(/city id or a two-letter country code/);
    expect(parsed.errors.checkOut).toBe('checkOut must be after checkIn');
    expect(parsed.errors.guests).toMatch(/at least 1/);
  });

  it('rejects a check-in before today, a reversed price, a rating outside 1 to 5, and order without sort', () => {
    const parsed = parseHotelSearch({
      countryCode: 'eg',
      checkIn: '2020-01-01',
      checkOut: '2020-01-03',
      guests: '1',
      minPrice: '20',
      maxPrice: '10',
      minRating: '6',
      order: 'desc',
    });
    expect(parsed.ready).toBe(false);
    expect(parsed.errors.checkIn).toMatch(/before today/);
    expect(parsed.errors.maxPrice).toMatch(/not be lower/);
    expect(parsed.errors.minRating).toMatch(/1 to 5/);
    expect(parsed.errors.order).toBe('order requires sort');
  });

  it('builds the API query and keeps the same criteria in the address', () => {
    const parsed = parseHotelSearch({ ...stay, rooms: '1', minPrice: '1000', sort: 'price', order: 'asc', page: '2' });
    expect(parsed.ready).toBe(true);
    expect(parsed.query).toEqual({
      cityId: 'cairo',
      checkIn: '2030-06-01',
      checkOut: '2030-06-04',
      guests: 2,
      rooms: 1,
      minPrice: 1000,
      sort: 'price',
      order: 'asc',
      page: 2,
    });
    expect(hotelSearchHref(parsed.values, 2)).toBe(
      '/hotels/search?cityId=cairo&checkIn=2030-06-01&checkOut=2030-06-04&guests=2&rooms=1&minPrice=1000&sort=price&order=asc&page=2',
    );
    expect(hotelReservationHref({ hotelId: 'hotel-1', checkIn: '2030-06-01', checkOut: '2030-06-04', guests: '2', roomId: 'room-1' })).toBe(
      '/hotel-bookings/new?hotelId=hotel-1&checkIn=2030-06-01&checkOut=2030-06-04&guests=2&roomId=room-1',
    );
  });
});
