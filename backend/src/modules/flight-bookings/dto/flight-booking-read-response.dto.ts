import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TripType } from '../../flights/round-trip';
import { FlightBookingStatus } from '../flight-booking-status';
import { BookingRefundDto } from '../../payments/dto/booking-refund.dto';

export class FlightBookingPassengerReadDto {
  @ApiProperty({ example: '67a1b2c3d4e5f67890123456' })
  id!: string;

  @ApiProperty({ example: 'Amira' })
  firstName!: string;

  @ApiProperty({ example: 'Hassan' })
  lastName!: string;

  @ApiProperty({ example: 'amira@example.com' })
  email!: string;

  @ApiProperty({ example: 1, minimum: 0 })
  extraBags!: number;

  @ApiProperty({ type: [Number], example: [12.5], description: 'Extra bag weights in kg. Passport/ID numbers and date of birth are not included in booking reads.' })
  extraBagWeightsKg!: number[];

  @ApiPropertyOptional({ example: [{ direction: 'outbound', seatId: '12A' }], description: 'Selected seats, if any, for this passenger on each booking segment.' })
  seats?: { direction: 'outbound' | 'return'; seatId: string }[];
}

export class FlightBookingReadAirlineDto {
  @ApiProperty({ example: 'Wayora Air' })
  name!: string;

  @ApiProperty({ example: 'WA' })
  code!: string;
}

export class FlightBookingReadFlightDto {
  @ApiProperty({ example: '67a1b2c3d4e5f67890123456' })
  id!: string;

  @ApiProperty({ example: 'MS777' })
  flightNumber!: string;

  @ApiProperty({ type: FlightBookingReadAirlineDto })
  airline!: FlightBookingReadAirlineDto;

  @ApiProperty({ example: 'CAI' })
  departureAirport!: string;

  @ApiProperty({ example: 'LHR' })
  arrivalAirport!: string;

  @ApiProperty({ example: '2040-02-01T10:00:00.000Z', format: 'date-time' })
  departureTime!: string;

  @ApiProperty({ example: '2040-02-01T14:00:00.000Z', format: 'date-time' })
  arrivalTime!: string;
}

export class FlightBookingReadCabinDto {
  @ApiProperty({ example: '67a1b2c3d4e5f67890123456' })
  id!: string;

  @ApiProperty({ example: 'Economy' })
  type!: string;
}

export class FlightBookingSegmentReadDto {
  @ApiProperty({ enum: ['outbound', 'return'], example: 'outbound' })
  direction!: 'outbound' | 'return';

  @ApiProperty({ type: FlightBookingReadFlightDto })
  flight!: FlightBookingReadFlightDto;

  @ApiProperty({ type: FlightBookingReadCabinDto })
  cabin!: FlightBookingReadCabinDto;
}

export class FlightBookingReadResponseDto {
  @ApiProperty({
    example: 'A1B2C3D4E5F67890',
    description: 'Stable FLT-23 booking reference.',
  })
  bookingReference!: string;

  @ApiProperty({ example: '67a1b2c3d4e5f67890123456' })
  id!: string;

  @ApiProperty({ enum: TripType })
  tripType!: TripType;

  @ApiProperty({ enum: FlightBookingStatus })
  status!: FlightBookingStatus;

  @ApiProperty({ type: [FlightBookingSegmentReadDto] })
  segments!: FlightBookingSegmentReadDto[];

  @ApiProperty({ type: [FlightBookingPassengerReadDto] })
  passengers!: FlightBookingPassengerReadDto[];

  @ApiProperty({ example: 2, description: 'Number of seats held or booked across each flight segment.' })
  seats!: number;

  @ApiProperty({ example: { value: 50500, currency: 'EGP' } })
  totalAmount!: { value: number; currency: string };

  @ApiProperty({ example: '2040-01-01T10:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiPropertyOptional({
    example: '2040-01-01T10:10:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  holdExpiresAt!: string | null;

  @ApiPropertyOptional({ type: BookingRefundDto })
  refund?: BookingRefundDto;
}

export class FlightBookingGroupsResponseDto {
  @ApiProperty({ type: [FlightBookingReadResponseDto] })
  upcoming!: FlightBookingReadResponseDto[];

  @ApiProperty({ type: [FlightBookingReadResponseDto] })
  past!: FlightBookingReadResponseDto[];

  @ApiProperty({ type: [FlightBookingReadResponseDto] })
  cancelled!: FlightBookingReadResponseDto[];
}
