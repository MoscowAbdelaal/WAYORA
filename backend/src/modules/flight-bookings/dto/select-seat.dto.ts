import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsMongoId, IsOptional, IsString, Matches } from 'class-validator';
import { SEAT_ID_PATTERN } from '../../flights/seat-layout';

export enum FlightBookingSegmentDirection {
  Outbound = 'outbound',
  Return = 'return',
}

/** Body of PATCH /api/flight-bookings/:id/seat (FLT-28, optional). */
export class SelectSeatDto {
  @ApiProperty({
    example: '6712f8a64ed426807929a555',
    description: "The passenger's `_id`, as returned in the booking's `passengers` array.",
  })
  @IsMongoId()
  passengerId!: string;

  @ApiPropertyOptional({ enum: FlightBookingSegmentDirection, default: FlightBookingSegmentDirection.Outbound, description: 'Booking segment for this seat. Defaults to outbound for backward compatibility.' })
  @IsOptional()
  @IsEnum(FlightBookingSegmentDirection)
  direction?: FlightBookingSegmentDirection;

  @ApiProperty({
    example: '12A',
    pattern: SEAT_ID_PATTERN.source,
    description:
      "Row number (from 1, no leading zeros) followed by an upper-case seat letter, in the booking's cabin. Rows are " +
      'numbered per cabin. Letters: First and Business A C D F; Premium Economy and Economy A–F. ' +
      'See GET /api/flights/{id}/seats.',
  })
  @IsString()
  @Matches(SEAT_ID_PATTERN, { message: 'seatId must be a row number followed by a seat letter, e.g. 12A' })
  seatId!: string;
}
