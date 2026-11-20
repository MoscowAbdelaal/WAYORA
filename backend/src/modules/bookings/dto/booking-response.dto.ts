import { ApiProperty } from '@nestjs/swagger';
import { BookingStatus } from '../booking-status';

export class BookingResponseDto {
  @ApiProperty({ example: '6712f8a64ed426807929a123' })
  id!: string;

  @ApiProperty({ example: 'WYR-7F31A9C2D4E6F8' })
  bookingReference!: string;

  @ApiProperty({ example: '6712f8a64ed426807929a789' })
  flightId!: string;

  @ApiProperty({ example: 'MS985' })
  flightNumber!: string;

  @ApiProperty({ example: '6712f8a64ed426807929a456' })
  airlineId!: string;

  @ApiProperty({ example: 'CAI' })
  departureAirport!: string;

  @ApiProperty({ example: 'LHR' })
  arrivalAirport!: string;

  @ApiProperty({ example: '2030-12-01T12:30:00.000Z' })
  departureTime!: string;

  @ApiProperty({ example: '2030-12-01T18:45:00.000Z' })
  arrivalTime!: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 9 })
  passengerCount!: number;

  @ApiProperty({ enum: BookingStatus, example: BookingStatus.PendingPayment })
  status!: BookingStatus;

  @ApiProperty({ example: '2030-10-01T09:00:00.000Z' })
  createdAt!: string;
}
