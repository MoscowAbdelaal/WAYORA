import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { IsAirportCode } from '../validators/is-airport-code.decorator';

export const LOCAL_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * One-way flight search criteria (FLT-11). FLT-12 filters/sorting and FLT-15 round-trip, passenger-type
 * and cabin-class criteria are added later as optional properties, so existing requests stay valid.
 */
export class SearchFlightsQueryDto {
  @ApiProperty({ example: 'CAI', description: 'Departure airport iata_code from GET /api/airports (case-insensitive).' })
  @IsAirportCode()
  departureAirport!: string;

  @ApiProperty({ example: 'LHR', description: 'Arrival airport iata_code; must differ from departureAirport.' })
  @IsAirportCode()
  arrivalAirport!: string;

  @ApiProperty({
    example: '2026-12-01',
    description:
      "Calendar date (YYYY-MM-DD, no time) in the departure airport's local time zone. Must not be before today at " +
      'the departure airport.',
  })
  @IsString()
  @Matches(LOCAL_DATE_PATTERN, { message: 'departureDate must use the format YYYY-MM-DD' })
  departureDate!: string;

  @ApiProperty({ type: 'integer', example: 2, minimum: 1, description: 'Number of passengers (seats) needed.' })
  @Type(() => Number)
  @IsInt({ message: 'passengers must be a whole number' })
  @Min(1, { message: 'passengers must be at least 1' })
  passengers!: number;

  @ApiPropertyOptional({ type: 'integer', default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ type: 'integer', default: 10, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 10;
}
