import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  HOTEL_ADDRESS_MAX,
  HOTEL_AMENITY_LIMIT,
  HOTEL_AMENITY_MAX,
  HOTEL_DESCRIPTION_MAX,
  HOTEL_NAME_MAX,
  HOTEL_STAR_MAX,
  HOTEL_STAR_MIN,
  Trimmed,
  UniqueAmenities,
  normalizeAmenities,
  normalizeCountryCode,
  toStarClassification,
} from './hotel-fields';

/** Partial multipart edit. A replacement photo set may be sent as the `files` part. */
export class UpdateHotelDto {
  @ApiPropertyOptional({ example: 'Nile View Hotel', maxLength: HOTEL_NAME_MAX })
  @ValidateIf((_object, value) => value !== undefined)
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(HOTEL_NAME_MAX)
  name?: string;

  @ApiPropertyOptional({ example: '12 Corniche El Nil', maxLength: HOTEL_ADDRESS_MAX })
  @ValidateIf((_object, value) => value !== undefined)
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(HOTEL_ADDRESS_MAX)
  address?: string;

  @ApiPropertyOptional({ example: 'cairo', description: 'Exact canonical Cities.csv city_id.' })
  @ValidateIf((_object, value) => value !== undefined)
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  cityId?: string;

  @ApiPropertyOptional({ example: 'EG', description: 'Canonical Countries.csv country code for the selected city.' })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(normalizeCountryCode)
  @IsString()
  @Matches(/^[A-Z]{2}$/, { message: 'countryCode must be a two-letter seeded country code' })
  countryCode?: string;

  @ApiPropertyOptional({ maxLength: HOTEL_DESCRIPTION_MAX })
  @ValidateIf((_object, value) => value !== undefined)
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(HOTEL_DESCRIPTION_MAX)
  description?: string;

  @ApiPropertyOptional({ example: 5, minimum: HOTEL_STAR_MIN, maximum: HOTEL_STAR_MAX })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(toStarClassification)
  @IsInt({ message: 'starClassification must be a whole number from 1 to 5' })
  @Min(HOTEL_STAR_MIN)
  @Max(HOTEL_STAR_MAX)
  starClassification?: number;

  @ApiPropertyOptional({ example: ['Wi-Fi', 'Pool', 'Gym'] })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(normalizeAmenities)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(HOTEL_AMENITY_LIMIT)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(HOTEL_AMENITY_MAX, { each: true })
  @UniqueAmenities()
  amenities?: string[];
}
