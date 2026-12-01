import { ApiProperty } from '@nestjs/swagger';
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

/** Text fields of the multipart create request. Photos are the GEN-08 `files` part. */
export class CreateHotelDto {
  @ApiProperty({ example: 'Nile View Hotel', maxLength: HOTEL_NAME_MAX })
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(HOTEL_NAME_MAX)
  name!: string;

  @ApiProperty({ example: '12 Corniche El Nil', maxLength: HOTEL_ADDRESS_MAX })
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(HOTEL_ADDRESS_MAX)
  address!: string;

  @ApiProperty({ example: 'cairo', description: 'Exact canonical Cities.csv city_id.' })
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  cityId!: string;

  @ApiProperty({ example: 'EG', description: 'Canonical Countries.csv country code for the selected city.' })
  @Transform(normalizeCountryCode)
  @IsString()
  @Matches(/^[A-Z]{2}$/, { message: 'countryCode must be a two-letter seeded country code' })
  countryCode!: string;

  @ApiProperty({ example: 'A riverside hotel near downtown Cairo.', maxLength: HOTEL_DESCRIPTION_MAX })
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(HOTEL_DESCRIPTION_MAX)
  description!: string;

  @ApiProperty({ example: 4, minimum: HOTEL_STAR_MIN, maximum: HOTEL_STAR_MAX })
  @Transform(toStarClassification)
  @IsInt({ message: 'starClassification must be a whole number from 1 to 5' })
  @Min(HOTEL_STAR_MIN)
  @Max(HOTEL_STAR_MAX)
  starClassification!: number;

  @ApiProperty({
    example: ['Wi-Fi', 'Pool'],
    description: 'Hotel amenities. No official amenity catalog is defined; send unique non-empty labels.',
  })
  @Transform(normalizeAmenities)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(HOTEL_AMENITY_LIMIT)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(HOTEL_AMENITY_MAX, { each: true })
  @UniqueAmenities()
  amenities!: string[];
}
