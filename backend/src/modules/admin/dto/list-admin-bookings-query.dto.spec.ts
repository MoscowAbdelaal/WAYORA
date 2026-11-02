import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AdminBookingType } from '../booking-read-repository';
import { ListAdminBookingsQueryDto } from './list-admin-bookings-query.dto';

describe('ListAdminBookingsQueryDto', () => {
  it('accepts a booking type, source status, date range, and pagination', async () => {
    const query = plainToInstance(ListAdminBookingsQueryDto, {
      bookingType: AdminBookingType.Flight,
      status: 'Pending Payment',
      dateFrom: '2026-12-01T00:00:00.000Z',
      dateTo: '2026-12-31T23:59:59.999Z',
      page: '2',
      limit: '50',
    });

    expect(await validate(query)).toHaveLength(0);
    expect(query.page).toBe(2);
    expect(query.limit).toBe(50);
  });

  it('rejects unknown types, malformed dates, and invalid pagination', async () => {
    const query = plainToInstance(ListAdminBookingsQueryDto, {
      bookingType: 'train',
      dateFrom: 'tomorrow',
      page: '0',
      limit: '101',
    });
    const errors = await validate(query);

    expect(errors.map(({ property }) => property)).toEqual(expect.arrayContaining([
      'bookingType',
      'dateFrom',
      'page',
      'limit',
    ]));
  });
});
