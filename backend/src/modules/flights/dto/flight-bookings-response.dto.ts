import { ApiProperty } from '@nestjs/swagger';
import { FlightBookingStatus } from '../../flight-bookings/flight-booking-status';
import { CabinType } from '../cabin-type';
import { FLIGHT_SCHEDULE_DOC, FlightScheduleDto } from './flight-schedule.dto';
import { FlightStatus } from '../flight-status';
import { TripType } from '../round-trip';
import { MANIFEST_LIST_STATUSES } from './list-flight-bookings-query.dto';

export class ManifestFlightDto {
  @ApiProperty() flightId!: string;
  @ApiProperty({ example: 'MS985' }) flightNumber!: string;
  @ApiProperty({ example: 'CAI' }) departureAirport!: string;
  @ApiProperty({ example: 'LHR' }) arrivalAirport!: string;
  @ApiProperty({ example: '2030-12-01T10:30:00.000Z' }) departureTime!: string;
  @ApiProperty({ example: '2030-12-01', description: 'Calendar date at the departure airport.' }) departureLocalDate!: string;
  @ApiProperty({ type: FlightScheduleDto, description: FLIGHT_SCHEDULE_DOC }) schedule!: FlightScheduleDto;
  @ApiProperty({ enum: FlightStatus, description: 'Effective status (FLT-30): a Scheduled flight past its departure time is Departed.' })
  status!: FlightStatus;
}

export class ManifestCabinDto {
  @ApiProperty() cabinId!: string;
  @ApiProperty({ enum: CabinType }) type!: CabinType;
  @ApiProperty({ example: 150 }) totalSeats!: number;
  @ApiProperty({ example: 120, description: 'Seats of Confirmed bookings (FLT-22 bookedSeats).' }) bookedSeats!: number;
  @ApiProperty({ example: 4, description: 'Seats of unexpired payment holds (FLT-22 heldSeats minus expired holds).' })
  heldSeats!: number;
  @ApiProperty({ example: 26, description: 'totalSeats - bookedSeats - heldSeats, never below 0 (FLT-22).' })
  seatsRemaining!: number;
}

export class ManifestBookingCabinDto {
  @ApiProperty() cabinId!: string;
  @ApiProperty({ enum: CabinType }) type!: CabinType;
}

export class ManifestPassengerDto {
  @ApiProperty() passengerId!: string;
  @ApiProperty({ example: 'Amira' }) firstName!: string;
  @ApiProperty({ example: 'Hassan' }) lastName!: string;
  @ApiProperty({
    example: '12A',
    nullable: true,
    type: String,
    description: 'Seat selected with FLT-28 on this flight; null when none is selected, for return segments, and for Cancelled bookings.',
  })
  seatId!: string | null;
}

export class ManifestBookingDto {
  @ApiProperty() bookingId!: string;
  @ApiProperty({ example: 'K7QM2XWD', nullable: true, type: String, description: 'Null only for bookings created before references existed.' })
  bookingReference!: string | null;
  @ApiProperty({ enum: MANIFEST_LIST_STATUSES }) status!: FlightBookingStatus;
  @ApiProperty({ enum: TripType }) tripType!: TripType;
  @ApiProperty({ enum: ['Outbound', 'Return'], description: 'Which segment of the booking is this flight.' }) segment!: 'Outbound' | 'Return';
  @ApiProperty({ type: ManifestBookingCabinDto, description: 'Cabin booked on this flight.' })
  cabin!: ManifestBookingCabinDto;
  @ApiProperty({ example: 2, description: 'Number of seats booked (one per passenger).' }) seats!: number;
  @ApiProperty({ type: [ManifestPassengerDto] }) passengers!: ManifestPassengerDto[];
  @ApiProperty() createdAt!: string;
  @ApiProperty({ nullable: true, type: String }) cancelledAt!: string | null;
}

export class FlightBookingsResponseDto {
  @ApiProperty({ type: ManifestFlightDto }) flight!: ManifestFlightDto;
  @ApiProperty({ type: [ManifestCabinDto], description: 'Every configured cabin, in category order, with seats remaining.' })
  cabins!: ManifestCabinDto[];
  @ApiProperty({ type: [ManifestBookingDto] }) items!: ManifestBookingDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() totalPages!: number;
  @ApiProperty({ example: { status: null } }) filters!: { status: FlightBookingStatus | null };
}
