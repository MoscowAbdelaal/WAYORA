import { ApiProperty } from '@nestjs/swagger';
import { ExtraBaggageRuleSource } from '../../airlines/dto/baggage-policy-response.dto';
import { CabinType } from '../cabin-type';
import { FlightStatus } from '../flight-status';
import { FlightScheduleDto } from './flight-schedule.dto';

/** The extra-baggage rules that currently apply to a cabin (FLT-08), as the booking workflow resolves them. */
export class ManagedCabinExtraBaggageDto {
  @ApiProperty({
    enum: ExtraBaggageRuleSource,
    example: ExtraBaggageRuleSource.Airline,
    description: "cabin = this cabin's own override, airline = the airline default, none = nothing configured (no extra bags).",
  })
  source!: ExtraBaggageRuleSource;

  @ApiProperty({ type: Number, nullable: true, example: 25000, description: 'Price per extra bag in minor units; null when source is none.' })
  extraBagPrice!: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'EGP', description: 'Currency of extraBagPrice; null when source is none.' })
  currency!: string | null;

  @ApiProperty({ example: 2, description: 'Maximum extra bags per passenger; 0 when source is none.' })
  maxExtraBagsPerPassenger!: number;
}

/** A cabin with its inventory, as only the owning airline's moderator sees it. */
export class ManagedCabinDto {
  @ApiProperty({ example: '6712f8a64ed426807929a790', description: 'Cabin ID for PATCH /api/flights/{id}/cabins/{cabinId}.' })
  id!: string;

  @ApiProperty({ enum: CabinType, example: CabinType.Economy })
  type!: CabinType;

  @ApiProperty({ example: 120 })
  totalSeats!: number;

  @ApiProperty({ example: 40, description: 'Seats of Confirmed bookings (FLT-22 counter).' })
  bookedSeats!: number;

  @ApiProperty({
    example: 3,
    description: 'Seats held by unexpired Pending Payment bookings. Holds past their 10-minute window are not counted.',
  })
  heldSeats!: number;

  @ApiProperty({ example: 77, description: 'totalSeats - bookedSeats - heldSeats, never below 0.' })
  seatsRemaining!: number;

  @ApiProperty({ example: 45050, description: 'Price per seat in minor units of the platform currency (PAY-04).' })
  price!: number;

  @ApiProperty({ example: 'EGP' })
  currency!: string;

  @ApiProperty({ example: 1, description: 'Free checked bags per passenger.' })
  freeBaggageAllowance!: number;

  @ApiProperty({ example: 23, description: 'Maximum weight per bag in kilograms.' })
  maxBaggageWeightKg!: number;

  @ApiProperty({ type: ManagedCabinExtraBaggageDto })
  extraBaggage!: ManagedCabinExtraBaggageDto;
}

/** One flight of the moderator's airline, in any status (FLT-30), for the flight-management screens. */
export class ManagedFlightDto {
  @ApiProperty({ example: '6712f8a64ed426807929a789' })
  id!: string;

  @ApiProperty({ example: 'MS985' })
  flightNumber!: string;

  @ApiProperty({ example: '6712f8a64ed426807929a700' })
  airlineId!: string;

  @ApiProperty({ example: 'CAI' })
  departureAirport!: string;

  @ApiProperty({ example: 'LHR' })
  arrivalAirport!: string;

  @ApiProperty({
    type: FlightScheduleDto,
    description:
      'GEN-06 times: `local` is the airport-local date-time with its UTC offset. In the list it is null only when an ' +
      "airport's reference time zone is missing or invalid; the single-flight endpoint returns 503 instead.",
  })
  schedule!: FlightScheduleDto;

  @ApiProperty({
    enum: FlightStatus,
    example: FlightStatus.Scheduled,
    description: 'Effective status (FLT-30): a Scheduled flight whose departure time has passed is reported as Departed.',
  })
  status!: FlightStatus;

  @ApiProperty({ type: String, nullable: true, example: null, description: 'When the flight was cancelled (FLT-06), else null.' })
  cancelledAt!: string | null;

  @ApiProperty({ type: [ManagedCabinDto], description: 'Configured cabins in category order (Economy to First).' })
  cabins!: ManagedCabinDto[];
}

export class ManagedFlightListResponseDto {
  @ApiProperty({ type: [ManagedFlightDto] })
  items!: ManagedFlightDto[];

  @ApiProperty({ example: 12 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;

  @ApiProperty({ example: 2 })
  totalPages!: number;
}
