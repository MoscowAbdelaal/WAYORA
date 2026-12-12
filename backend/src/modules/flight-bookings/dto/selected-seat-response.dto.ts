import { ApiProperty } from '@nestjs/swagger';
import { FlightBookingSegmentDirection } from './select-seat.dto';

/** The seat now assigned to the passenger (FLT-28, optional). */
export class SelectedSeatResponseDto {
  @ApiProperty({ example: '6712f8a64ed426807929a777' })
  bookingId!: string;

  @ApiProperty({ enum: FlightBookingSegmentDirection })
  direction!: FlightBookingSegmentDirection;

  @ApiProperty({ example: '6712f8a64ed426807929a555' })
  passengerId!: string;

  @ApiProperty({ example: '6712f8a64ed426807929a123' })
  flightId!: string;

  @ApiProperty({ example: '6712f8a64ed426807929a999', description: "The booking's cabin." })
  cabinId!: string;

  @ApiProperty({ example: '12A' })
  seatId!: string;
}
