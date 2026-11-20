import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { normalizeCountryCode, trimString } from './hotel-fields';

/** HTL-12 sort fields. No other field is supported. */
export enum HotelSearchSort {
  Price = 'price',
  Rating = 'rating',
}

/** GEN-05 sort direction. The tie-breaker stays ascending. */
export enum HotelSearchOrder {
  Asc = 'asc',
  Desc = 'desc',
}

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

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    description: 'Inclusive minimum nightly price, in minor units of the platform currency. Uses the cheapest qualifying room.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'minPrice must be a whole number of minor currency units' })
  @Min(0, { message: 'minPrice must not be negative' })
  minPrice?: number;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    description: 'Inclusive maximum nightly price, in minor units. Must not be lower than minPrice.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'maxPrice must be a whole number of minor currency units' })
  @Min(0, { message: 'maxPrice must not be negative' })
  maxPrice?: number;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: 5,
    description: 'Inclusive minimum average rating from 1 to 5. Unrated hotels are excluded.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'minRating must be a whole number from 1 to 5' })
  @Min(1, { message: 'minRating must be a whole number from 1 to 5' })
  @Max(5, { message: 'minRating must be a whole number from 1 to 5' })
  minRating?: number;

  @ApiPropertyOptional({
    enum: HotelSearchSort,
    description: 'price uses the cheapest qualifying room. rating uses the maintained average. Ties break by name, then id.',
  })
  @IsOptional()
  @IsEnum(HotelSearchSort, { message: 'sort must be price or rating' })
  sort?: HotelSearchSort;

  @ApiPropertyOptional({ enum: HotelSearchOrder, description: 'Direction for sort. Requires sort. Defaults to asc.' })
  @IsOptional()
  @IsEnum(HotelSearchOrder, { message: 'order must be asc or desc' })
  order?: HotelSearchOrder;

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
