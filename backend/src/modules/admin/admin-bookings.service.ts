import {
  BadRequestException,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { DEFAULT_PAGE_SIZE } from '../../common/pagination/pagination';
import {
  AdminBookingType,
  FLIGHT_BOOKING_READ_REPOSITORY,
  HOTEL_RESERVATION_READ_REPOSITORY,
} from './booking-read-repository';
import type {
  AdminBookingFilters,
  AdminBookingReadRepository,
  AdminBookingRecord,
} from './booking-read-repository';
import { ListAdminBookingsQueryDto } from './dto/list-admin-bookings-query.dto';

export interface TypedBooking extends AdminBookingRecord {
  bookingType: AdminBookingType;
}

@Injectable()
export class AdminBookingsService {
  constructor(
    private readonly platformCurrency: PlatformCurrencyService,
    @Optional() @Inject(FLIGHT_BOOKING_READ_REPOSITORY)
    private readonly flightBookings?: AdminBookingReadRepository,
    @Optional() @Inject(HOTEL_RESERVATION_READ_REPOSITORY)
    private readonly hotelReservations?: AdminBookingReadRepository,
  ) {}

  async listBookings(query: ListAdminBookingsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const skip = (page - 1) * limit;
    const filters = toFilters(query);

    if (query.bookingType === AdminBookingType.Flight) {
      return this.listSingleType(
        AdminBookingType.Flight,
        this.requireRepository(AdminBookingType.Flight),
        filters,
        page,
        limit,
        skip,
      );
    }
    if (query.bookingType === AdminBookingType.Hotel) {
      return this.listSingleType(
        AdminBookingType.Hotel,
        this.requireRepository(AdminBookingType.Hotel),
        filters,
        page,
        limit,
        skip,
      );
    }

    const flights = this.requireRepository(AdminBookingType.Flight);
    const hotels = this.requireRepository(AdminBookingType.Hotel);
    const prefixSize = skip + limit;
    const [flightTotal, hotelTotal, flightResults, hotelResults] = await Promise.all([
      flights.count(filters),
      hotels.count(filters),
      flights.list(filters, { skip: 0, limit: prefixSize }),
      hotels.list(filters, { skip: 0, limit: prefixSize }),
    ]);
    await this.assertCurrencies([...flightResults, ...hotelResults]);
    const total = flightTotal + hotelTotal;
    const bookings = [
      ...flightResults.map((booking): TypedBooking => ({ ...booking, bookingType: AdminBookingType.Flight })),
      ...hotelResults.map((booking): TypedBooking => ({ ...booking, bookingType: AdminBookingType.Hotel })),
    ]
      .sort(compareBookings)
      .slice(skip, skip + limit);

    return { bookings, pagination: pagination(page, limit, total) };
  }

  private async listSingleType(
    bookingType: AdminBookingType,
    repository: AdminBookingReadRepository,
    filters: AdminBookingFilters,
    page: number,
    limit: number,
    skip: number,
  ) {
    const [total, records] = await Promise.all([
      repository.count(filters),
      repository.list(filters, { skip, limit }),
    ]);
    await this.assertCurrencies(records);
    return {
      bookings: records.map((booking): TypedBooking => ({ ...booking, bookingType })),
      pagination: pagination(page, limit, total),
    };
  }

  private requireRepository(type: AdminBookingType): AdminBookingReadRepository {
    const repository = type === AdminBookingType.Flight
      ? this.flightBookings
      : this.hotelReservations;
    if (!repository) {
      throw new ServiceUnavailableException(
        `${type} booking data is unavailable until its module registers the ACC-17 read adapter`,
      );
    }
    return repository;
  }

  private async assertCurrencies(records: AdminBookingRecord[]): Promise<void> {
    const currency = await this.platformCurrency.getCurrency();
    const mismatched = records.find((record) => record.amount.currency !== currency);
    if (mismatched) {
      throw new ServiceUnavailableException(
        `Booking ${mismatched.bookingReference} uses ${mismatched.amount.currency}; configured platform currency is ${currency}`,
      );
    }
  }
}

function toFilters(query: ListAdminBookingsQueryDto): AdminBookingFilters {
  const dateFrom = query.dateFrom ? new Date(query.dateFrom) : undefined;
  const dateTo = query.dateTo ? new Date(query.dateTo) : undefined;
  if (dateFrom && dateTo && dateFrom.getTime() > dateTo.getTime()) {
    throw new BadRequestException({
      message: ['dateFrom must be on or before dateTo'],
      errors: [{ field: 'dateFrom', messages: ['dateFrom must be on or before dateTo'] }],
    });
  }
  return { status: query.status?.trim() || undefined, dateFrom, dateTo };
}

function pagination(page: number, limit: number, total: number) {
  const totalPages = Math.ceil(total / limit);
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1 && totalPages > 0,
  };
}

function compareBookings(left: TypedBooking, right: TypedBooking): number {
  const dateOrder = right.dates.startDate.getTime() - left.dates.startDate.getTime();
  if (dateOrder !== 0) return dateOrder;
  const typeOrder = left.bookingType.localeCompare(right.bookingType);
  return typeOrder || left.bookingReference.localeCompare(right.bookingReference);
}
