import type { PlatformMoney } from '../../common/currency/platform-money';

export const FLIGHT_BOOKING_READ_REPOSITORY = 'FLIGHT_BOOKING_READ_REPOSITORY';
export const HOTEL_RESERVATION_READ_REPOSITORY = 'HOTEL_RESERVATION_READ_REPOSITORY';

export enum AdminBookingType {
  Flight = 'flight',
  Hotel = 'hotel',
}

export interface AdminBookingFilters {
  status?: string;
  /** Inclusive overlap filters against the dates of the booked service. */
  dateFrom?: Date;
  dateTo?: Date;
}

export interface AdminBookingRecord {
  bookingReference: string;
  user: { id: string; name: string };
  provider: { id: string; name: string };
  dates: { startDate: Date; endDate: Date };
  amount: PlatformMoney;
  /** Keep the source module's status unchanged; this layer defines no lifecycle values. */
  status: string;
}

export interface AdminBookingReadRepository {
  /** Count records matching exactly the same filters accepted by list(). */
  count(filters: AdminBookingFilters): Promise<number>;
  /** Return source records sorted by dates.startDate descending, then reference ascending. */
  list(
    filters: AdminBookingFilters,
    options: { skip: number; limit: number },
  ): Promise<AdminBookingRecord[]>;
}
