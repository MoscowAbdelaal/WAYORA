import { ApiProperty } from '@nestjs/swagger';
import { CabinType } from '../cabin-type';

export class FlightSearchAirlineDto {
  @ApiProperty({ example: '6712f8a64ed426807929a456' })
  id!: string;

  @ApiProperty({ example: 'EgyptAir' })
  name!: string;

  @ApiProperty({ example: 'MS' })
  code!: string;

  @ApiProperty({ example: 'https://cdn.example.com/airlines/ms.png' })
  logoUrl!: string;
}

/** A cabin that can seat every requested passenger; `cabinId` is what the FLT-22 hold step takes. */
export class FlightSearchCabinDto {
  @ApiProperty({ example: '6712f8a64ed426807929a999', description: 'Cabin ID to pass to the booking/hold step.' })
  cabinId!: string;

  @ApiProperty({ enum: CabinType, example: CabinType.Economy })
  type!: CabinType;

  @ApiProperty({ example: 45050, description: 'Price per seat in minor units of the platform currency (PAY-04).' })
  price!: number;

  @ApiProperty({ example: 'EGP', description: 'Configured platform transaction currency code (PAY-04).' })
  currency!: string;

  @ApiProperty({
    example: 37,
    description: 'Total seats - booked seats - active (unexpired) held seats, at the time of the search.',
  })
  availableSeats!: number;

  @ApiProperty({ example: 1, description: 'Free checked bags per passenger.' })
  freeBaggageAllowance!: number;

  @ApiProperty({ example: 23, description: 'Kilograms per bag.' })
  maxBaggageWeightKg!: number;
}

export class FlightSearchResultDto {
  @ApiProperty({ example: '6712f8a64ed426807929a789', description: 'Flight ID to pass to the booking/hold step.' })
  flightId!: string;

  @ApiProperty({ example: 'MS777' })
  flightNumber!: string;

  @ApiProperty({ type: FlightSearchAirlineDto })
  airline!: FlightSearchAirlineDto;

  @ApiProperty({ example: 'CAI' })
  departureAirport!: string;

  @ApiProperty({ example: 'LHR' })
  arrivalAirport!: string;

  @ApiProperty({ example: '2026-12-01T12:30:00.000Z', description: 'Departure instant (UTC, ISO 8601).' })
  departureTime!: string;

  @ApiProperty({ example: '2026-12-01T17:45:00.000Z', description: 'Arrival instant (UTC, ISO 8601).' })
  arrivalTime!: string;

  @ApiProperty({ example: '2026-12-01T14:30', description: "Departure in the departure airport's local time." })
  departureLocalTime!: string;

  @ApiProperty({ example: '2026-12-01T17:45', description: "Arrival in the arrival airport's local time." })
  arrivalLocalTime!: string;

  @ApiProperty({
    type: [FlightSearchCabinDto],
    description: 'Only the cabins with enough available seats for all requested passengers; never empty.',
  })
  cabins!: FlightSearchCabinDto[];
}

/** GEN-05 paginated shape; identical for empty and non-empty results. */
export class FlightSearchResponseDto {
  @ApiProperty({ type: [FlightSearchResultDto] })
  items!: FlightSearchResultDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}
