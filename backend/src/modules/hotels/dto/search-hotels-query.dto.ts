import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { normalizeCountryCode, trimString } from './hotel-fields';

const emptyToUndefined = ({ value }: { value: unknown }) => {
  const trimmed = trimString({ value });
  return trimmed === '' ? undefined : trimmed;
};

/** Public hotel search criteria (HTL-11). */
export class SearchHotelsQueryDto {
  @ApiPropertyOptional({ example: 'cairo', description: 'Exact canonical Cities.csv city_id. Provide this or countryCode.' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(80)
  cityId?: string;

  @ApiPropertyOptional({
    example: 'EG',
    description: 'Exact canonical Countries.csv code. Provide this or cityId. Matched case-insensitively, then stored uppercase.',
  })
  @IsOptional()
  @Transform(normalizeCountryCode)
  @IsString()
  @Matches(/^[A-Z]{2}$/, { message: 'countryCode must be a two-letter seeded country code' })
  countryCode?: string;

  @ApiProperty({ example: '2026-12-01', description: 'Stay start, YYYY-MM-DD. Must not be before today (UTC).' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'checkIn must be a calendar date (YYYY-MM-DD)' })
  checkIn!: string;

  @ApiProperty({ example: '2026-12-04', description: 'Stay end, YYYY-MM-DD. Must be after checkIn.' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'checkOut must be a calendar date (YYYY-MM-DD)' })
  checkOut!: string;

  @ApiProperty({ type: 'integer', example: 2, minimum: 1, description: 'Guests who must fit in the requested rooms.' })
  @Type(() => Number)
  @IsInt({ message: 'guests must be a whole number' })
  @Min(1, { message: 'guests must be at least 1' })
  guests!: number;

  @ApiPropertyOptional({
    type: 'integer',
    example: 1,
    minimum: 1,
    description: 'Rooms requested for the stay. Defaults to 1 when omitted.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'rooms must be a whole number' })
  @Min(1, { message: 'rooms must be at least 1' })
  rooms?: number;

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
