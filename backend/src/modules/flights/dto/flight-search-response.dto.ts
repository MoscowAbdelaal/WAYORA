import { ApiProperty } from '@nestjs/swagger';
import { FLIGHT_SCHEDULE_DOC, FlightScheduleDto } from './flight-schedule.dto';
import { CabinType } from '../cabin-type';
import { ROUND_TRIP_COMPATIBILITY_DESCRIPTION, ROUND_TRIP_COMPATIBILITY_RULE, TripType } from '../round-trip';
import { FlightSortField, SortOrder } from './search-flights-query.dto';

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

  @ApiProperty({ type: FlightScheduleDto, description: FLIGHT_SCHEDULE_DOC })
  schedule!: FlightScheduleDto;

  @ApiProperty({
    type: [FlightSearchCabinDto],
    description: 'Only the cabins with enough available seats for all requested passengers; never empty.',
  })
  cabins!: FlightSearchCabinDto[];
}

/** GEN-05 paginated shape; identical for empty and non-empty results. */
export class FlightSearchResponseDto {
  @ApiProperty({ example: 'EGP', description: 'Configured platform currency code (PAY-04), also present when no flights match.' })
  currency!: string;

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

/** FLT-15 price filter and sort that were applied (null = not applied). Applies to every segment. */
export class SearchFiltersDto {
  @ApiProperty({ type: 'integer', nullable: true, example: 30000, description: 'Inclusive minimum fare per passenger (minor units).' })
  minPrice!: number | null;

  @ApiProperty({ type: 'integer', nullable: true, example: 60000, description: 'Inclusive maximum fare per passenger (minor units).' })
  maxPrice!: number | null;

  @ApiProperty({ enum: FlightSortField, nullable: true, example: FlightSortField.Price, description: 'null = default order (departureTime, then flight ID).' })
  sort!: FlightSortField | null;

  @ApiProperty({ enum: SortOrder, nullable: true, example: SortOrder.Asc, description: 'null when sort is null.' })
  order!: SortOrder | null;

  @ApiProperty({ enum: CabinType, nullable: true, example: null, description: 'FLT-12(c) cabin-class filter; null = every cabin.' })
  cabinType!: CabinType | null;
}

/** The criteria a one-way search applied, after normalization. */
export class OneWaySearchCriteriaDto {
  @ApiProperty({ example: 'CAI' })
  departureAirport!: string;

  @ApiProperty({ example: 'LHR' })
  arrivalAirport!: string;

  @ApiProperty({ example: '2026-12-01', description: 'Local date at the departure airport.' })
  departureDate!: string;

  @ApiProperty({ example: 2 })
  passengers!: number;
}

/** One-way search result: the GEN-05 page plus the applied criteria and FLT-15 filters, so the client can keep them. */
export class OneWaySearchResponseDto extends FlightSearchResponseDto {
  @ApiProperty({ type: OneWaySearchCriteriaDto })
  criteria!: OneWaySearchCriteriaDto;

  @ApiProperty({ type: SearchFiltersDto })
  filters!: SearchFiltersDto;
}

/** The criteria a round-trip search applied, after normalization. */
export class RoundTripSearchCriteriaDto {
  @ApiProperty({ example: 'CAI', description: 'Origin; departure airport of the outbound segment.' })
  departureAirport!: string;

  @ApiProperty({ example: 'LHR', description: 'Destination; departure airport of the return segment.' })
  arrivalAirport!: string;

  @ApiProperty({ example: '2026-12-01', description: 'Outbound local date at the origin airport.' })
  departureDate!: string;

  @ApiProperty({ example: '2026-12-08', description: 'Return local date at the destination airport.' })
  returnDate!: string;

  @ApiProperty({ example: 2, description: 'Seats needed on each segment.' })
  passengers!: number;
}

export class RoundTripCompatibilityDto {
  @ApiProperty({ enum: [ROUND_TRIP_COMPATIBILITY_RULE], example: ROUND_TRIP_COMPATIBILITY_RULE })
  rule!: string;

  @ApiProperty({ example: ROUND_TRIP_COMPATIBILITY_DESCRIPTION })
  description!: string;
}

/**
 * Round-trip search result (FLT-12): one trip with two associated segments, not two independent purchases.
 * Every listed outbound option has at least one compatible return option and vice versa; if either segment
 * has none, both lists are empty. Pass the chosen outbound and return flightId/cabinId to the booking step as
 * one RoundTripSelection (docs/api/round-trip-booking-contract.md).
 */
export class RoundTripSearchResponseDto {
  @ApiProperty({ enum: [TripType.RoundTrip], example: TripType.RoundTrip })
  tripType!: TripType.RoundTrip;

  @ApiProperty({ example: 'EGP', description: 'Configured platform currency code (PAY-04), also present when no flights match.' })
  currency!: string;

  @ApiProperty({ type: RoundTripSearchCriteriaDto })
  criteria!: RoundTripSearchCriteriaDto;

  @ApiProperty({ type: SearchFiltersDto, description: 'Applied to the outbound and return segments independently.' })
  filters!: SearchFiltersDto;

  @ApiProperty({ type: RoundTripCompatibilityDto })
  compatibility!: RoundTripCompatibilityDto;

  @ApiProperty({
    type: FlightSearchResponseDto,
    description: 'Origin -> destination options on departureDate (page/limit), each with a compatible return option.',
  })
  outbound!: FlightSearchResponseDto;

  @ApiProperty({
    type: FlightSearchResponseDto,
    description: 'Destination -> origin options on returnDate (returnPage/returnLimit), each with a compatible outbound option.',
  })
  return!: FlightSearchResponseDto;
}
