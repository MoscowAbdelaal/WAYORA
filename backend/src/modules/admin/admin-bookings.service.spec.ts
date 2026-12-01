import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import {
  AdminBookingReadRepository,
  AdminBookingRecord,
  AdminBookingType,
} from './booking-read-repository';
import { AdminBookingsService } from './admin-bookings.service';
import { ListAdminBookingsQueryDto } from './dto/list-admin-bookings-query.dto';

describe('AdminBookingsService', () => {
  let service: AdminBookingsService;
  let flights: jest.Mocked<AdminBookingReadRepository>;
  let hotels: jest.Mocked<AdminBookingReadRepository>;
  const range = {
    dateFrom: new Date('2026-12-01T00:00:00.000Z'),
    dateTo: new Date('2026-12-31T23:59:59.999Z'),
  };

  beforeEach(() => {
    flights = repository([
      record('F-1', '2026-12-04T08:00:00.000Z', '2026-12-04T12:00:00.000Z'),
      record('F-2', '2026-12-02T08:00:00.000Z', '2026-12-02T12:00:00.000Z'),
      record('F-3', '2026-11-01T08:00:00.000Z', '2026-11-01T12:00:00.000Z'),
    ]);
    hotels = repository([
      record('H-1', '2026-12-03T10:00:00.000Z', '2026-12-05T10:00:00.000Z'),
      record('H-2', '2026-12-01T10:00:00.000Z', '2026-12-02T10:00:00.000Z'),
    ]);
    service = new AdminBookingsService(platformCurrency, flights, hotels);
  });

  it('merges both sources and paginates the combined list in date order', async () => {
    const result = await service.listBookings(Object.assign(new ListAdminBookingsQueryDto(), {
      page: 2,
      limit: 2,
    }));

    expect(result.bookings.map(({ bookingReference, bookingType }) => [bookingReference, bookingType]))
      .toEqual([
        ['F-2', AdminBookingType.Flight],
        ['H-2', AdminBookingType.Hotel],
      ]);
    expect(result.pagination).toEqual({
      page: 2,
      limit: 2,
      total: 5,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
    });
    expect(flights.list).toHaveBeenCalledWith({}, { skip: 0, limit: 4 });
    expect(hotels.list).toHaveBeenCalledWith({}, { skip: 0, limit: 4 });
  });

  it('filters one booking type and passes status and date range to that source', async () => {
    const query = Object.assign(new ListAdminBookingsQueryDto(), {
      bookingType: AdminBookingType.Hotel,
      status: 'Confirmed',
      dateFrom: '2026-12-01T00:00:00.000Z',
      dateTo: '2026-12-31T23:59:59.999Z',
      page: 2,
      limit: 1,
    });

    const result = await service.listBookings(query);

    expect(result.bookings.map(({ bookingType }) => bookingType)).toEqual([AdminBookingType.Hotel]);
    expect(hotels.count).toHaveBeenCalledWith({ status: 'Confirmed', ...range });
    expect(hotels.list).toHaveBeenCalledWith(
      { status: 'Confirmed', ...range },
      { skip: 1, limit: 1 },
    );
    expect(flights.count).not.toHaveBeenCalled();
    expect(flights.list).not.toHaveBeenCalled();
  });

  it('uses only the flight source when the flight type is selected', async () => {
    const query = Object.assign(new ListAdminBookingsQueryDto(), {
      bookingType: AdminBookingType.Flight,
    });

    const result = await service.listBookings(query);

    expect(result.bookings.map(({ bookingType }) => bookingType))
      .toEqual([AdminBookingType.Flight, AdminBookingType.Flight, AdminBookingType.Flight]);
    expect(flights.count).toHaveBeenCalledWith({});
    expect(hotels.count).not.toHaveBeenCalled();
  });

  it('handles empty results with zero pages and no navigation flags', async () => {
    flights.count.mockResolvedValue(0);
    flights.list.mockResolvedValue([]);
    hotels.count.mockResolvedValue(0);
    hotels.list.mockResolvedValue([]);

    const result = await service.listBookings(new ListAdminBookingsQueryDto());

    expect(result).toEqual({
      bookings: [],
      pagination: {
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
  });

  it('rejects an inverted date range before calling the source modules', async () => {
    const query = Object.assign(new ListAdminBookingsQueryDto(), {
      dateFrom: '2026-12-31T00:00:00.000Z',
      dateTo: '2026-12-01T00:00:00.000Z',
    });

    await expect(service.listBookings(query)).rejects.toBeInstanceOf(BadRequestException);
    expect(flights.count).not.toHaveBeenCalled();
    expect(hotels.count).not.toHaveBeenCalled();
  });

  it('fails closed when a source adapter is not registered', async () => {
    const missingFlightAdapter = new AdminBookingsService(platformCurrency, undefined, hotels);
    await expect(missingFlightAdapter.listBookings(new ListAdminBookingsQueryDto()))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(missingFlightAdapter.listBookings(Object.assign(new ListAdminBookingsQueryDto(), {
      bookingType: AdminBookingType.Flight,
    }))).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('fails closed when either source returns an amount in a different currency', async () => {
    const wrongCurrency = repository([record('BAD-1', '2026-12-04T08:00:00.000Z', '2026-12-04T12:00:00.000Z', 'USD')]);
    const serviceWithWrongCurrency = new AdminBookingsService(platformCurrency, wrongCurrency, hotels);
    await expect(serviceWithWrongCurrency.listBookings(new ListAdminBookingsQueryDto()))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

const platformCurrency = { getCurrency: jest.fn(async () => 'EGP') } as unknown as PlatformCurrencyService;

function repository(records: AdminBookingRecord[]): jest.Mocked<AdminBookingReadRepository> {
  return {
    count: jest.fn().mockResolvedValue(records.length),
    list: jest.fn(async (_filters, { skip, limit }) => records.slice(skip, skip + limit)),
  };
}

function record(
  bookingReference: string,
  startDate: string,
  endDate: string,
  currency = 'EGP',
): AdminBookingRecord {
  return {
    bookingReference,
    user: { id: 'user-1', name: 'Test User' },
    provider: { id: 'provider-1', name: 'Test Provider' },
    dates: { startDate: new Date(startDate), endDate: new Date(endDate) },
    amount: { value: 12500, currency },
    status: 'Confirmed',
  };
}
