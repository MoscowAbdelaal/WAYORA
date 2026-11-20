import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { CabinType } from '../cabin-type';
import { TripType } from '../round-trip';
import { IsAirportCode } from '../validators/is-airport-code.decorator';

export const LOCAL_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** FLT-15 sort fields; no other field is supported. */
export enum FlightSortField {
  Price = 'price',
  Duration = 'duration',
  DepartureTime = 'departureTime',
}

/** GEN-05 sort direction. */
export enum SortOrder {
  Asc = 'asc',
  Desc = 'desc',
}

/**
 * Flight search criteria: one-way (FLT-11), round-trip (FLT-12), and the optional FLT-15 price filter and
 * sort. Cross-field rules (return* only for round trips, minPrice <= maxPrice, order only with sort) are
 * checked by FlightSearchService together with the route and dates, so all field errors are reported at once.
 */
export class SearchFlightsQueryDto {
  @ApiPropertyOptional({
    enum: TripType,
    default: TripType.OneWay,
    description: 'one-way (default) or round-trip. round-trip requires returnDate; one-way rejects the return* parameters.',
  })
  @IsOptional()
  @IsEnum(TripType, { message: 'tripType must be one-way or round-trip' })
  tripType: TripType = TripType.OneWay;

  @ApiProperty({ example: 'CAI', description: 'Departure (origin) airport iata_code from GET /api/airports (case-insensitive).' })
  @IsAirportCode()
  departureAirport!: string;

  @ApiProperty({ example: 'LHR', description: 'Arrival (destination) airport iata_code; must differ from departureAirport.' })
  @IsAirportCode()
  arrivalAirport!: string;

  @ApiProperty({
    example: '2026-12-01',
    description:
      "Outbound calendar date (YYYY-MM-DD, no time) in the departure airport's local time zone. Must not be before " +
      'today at the departure airport.',
  })
  @IsString()
  @Matches(LOCAL_DATE_PATTERN, { message: 'departureDate must use the format YYYY-MM-DD' })
  departureDate!: string;

  @ApiPropertyOptional({
    example: '2026-12-08',
    description:
      "Round trip only (required). Return calendar date (YYYY-MM-DD) in the arrival (destination) airport's local " +
      'time zone, where the return segment departs. Must not be earlier than departureDate or before today there.',
  })
  @IsOptional()
  @IsString()
  @Matches(LOCAL_DATE_PATTERN, { message: 'returnDate must use the format YYYY-MM-DD' })
  returnDate?: string;

  @ApiProperty({
    type: 'integer',
    example: 2,
    minimum: 1,
    description:
      'Number of seat-taking passengers needed on every segment: adults (12+) and children (2-11). FLT-12(b): infants ' +
      '(under 2) occupy no seat, so they are not counted here and never reduce availability; the booking step applies ' +
      'the infant fare and the adult/infant rules.',
  })
  @Type(() => Number)
  @IsInt({ message: 'passengers must be a whole number' })
  @Min(1, { message: 'passengers must be at least 1' })
  passengers!: number;

  @ApiPropertyOptional({
    enum: CabinType,
    example: CabinType.Business,
    description:
      'FLT-12(c): optional cabin-class filter. Only that cabin is listed for each flight, and flights without it ' +
      '(with enough seats and inside any price range) are left out. On a round trip it applies to the outbound and ' +
      'return segments. Omit to list every eligible cabin.',
  })
  @IsOptional()
  @IsEnum(CabinType, { message: `cabinType must be one of: ${Object.values(CabinType).join(', ')}` })
  cabinType?: CabinType;

  @ApiPropertyOptional({ type: 'integer', default: 1, minimum: 1, description: 'Page of (outbound) results.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ type: 'integer', default: 10, minimum: 1, maximum: 50, description: 'Page size of (outbound) results.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 10;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    example: 30000,
    description:
      'FLT-15: inclusive minimum fare per passenger, a whole number in minor units of the platform currency ' +
      '(PAY-04; e.g. 300.00 is sent as 30000). Only cabins whose fare is >= minPrice are kept.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'minPrice must be a whole number of minor currency units' })
  @Min(0, { message: 'minPrice must not be negative' })
  minPrice?: number;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    example: 60000,
    description:
      'FLT-15: inclusive maximum fare per passenger, in minor units of the platform currency. Only cabins whose ' +
      'fare is <= maxPrice are kept. Must not be lower than minPrice (equal is allowed).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'maxPrice must be a whole number of minor currency units' })
  @Min(0, { message: 'maxPrice must not be negative' })
  maxPrice?: number;

  @ApiPropertyOptional({
    enum: FlightSortField,
    description:
      'FLT-15: price = the lowest fare among the listed cabins (those with enough seats and inside the price range); ' +
      'duration = arrivalTime - departureTime in UTC; departureTime = the UTC departure instant (for one route this is ' +
      'also local departure-time order at the departure airport). Ties: earlier departureTime, then flight ID. ' +
      'Without sort, results keep the default order (departureTime ascending, then flight ID).',
  })
  @IsOptional()
  @IsEnum(FlightSortField, { message: 'sort must be price, duration or departureTime' })
  sort?: FlightSortField;

  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.Asc, description: 'Direction for sort (requires sort). The tie-breaker is always ascending.' })
  @IsOptional()
  @IsEnum(SortOrder, { message: 'order must be asc or desc' })
  order?: SortOrder;

  @ApiPropertyOptional({ type: 'integer', default: 1, minimum: 1, description: 'Round trip only: page of return results.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  returnPage?: number;

  @ApiPropertyOptional({ type: 'integer', default: 10, minimum: 1, maximum: 50, description: 'Round trip only: page size of return results.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  returnLimit?: number;
}
