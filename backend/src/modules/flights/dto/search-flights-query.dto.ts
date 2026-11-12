import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { TripType } from '../round-trip';
import { IsAirportCode } from '../validators/is-airport-code.decorator';

export const LOCAL_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Flight search criteria: one-way (FLT-11) and round-trip (FLT-12). FLT-15 price filters and sorting are
 * added later as optional properties, so existing requests stay valid. Whether returnDate/returnPage/
 * returnLimit fit the tripType is checked by FlightSearchService, together with the route and dates.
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

  @ApiProperty({ type: 'integer', example: 2, minimum: 1, description: 'Number of passengers (seats) needed on every segment.' })
  @Type(() => Number)
  @IsInt({ message: 'passengers must be a whole number' })
  @Min(1, { message: 'passengers must be at least 1' })
  passengers!: number;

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
