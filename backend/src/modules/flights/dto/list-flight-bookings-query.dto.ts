import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { FlightBookingStatus } from '../../flight-bookings/flight-booking-status';

/**
 * Booking statuses shown to airline moderators (FLT-29): Confirmed, Cancelled, and Completed (a Confirmed booking
 * after travel). Pending Payment and Expired are unpaid holds and never listed.
 */
export const MANIFEST_LIST_STATUSES = [
  FlightBookingStatus.Confirmed,
  FlightBookingStatus.Cancelled,
  FlightBookingStatus.Completed,
] as const;
export type ManifestListStatus = (typeof MANIFEST_LIST_STATUSES)[number];

/** Statuses whose passengers are exported in the CSV passenger list: only those who travel. */
export const MANIFEST_EXPORT_STATUSES = [FlightBookingStatus.Confirmed, FlightBookingStatus.Completed] as const;

export class ListFlightBookingsQueryDto {
  @ApiPropertyOptional({
    enum: MANIFEST_LIST_STATUSES,
    description: 'Only bookings in this status. Omit for Confirmed, Cancelled and Completed bookings.',
  })
  @IsOptional()
  @IsIn(MANIFEST_LIST_STATUSES, { message: `status must be one of: ${MANIFEST_LIST_STATUSES.join(', ')}` })
  status?: ManifestListStatus;

  @ApiPropertyOptional({ type: 'integer', default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ type: 'integer', default: 10, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 10;
}
