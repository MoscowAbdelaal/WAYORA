import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsPositive,
  Min,
  ValidateNested,
} from 'class-validator';
import { CabinType } from '../cabin-type';

/**
 * Keeps the raw JSON value so the global implicit conversion cannot turn "100" or true into numbers;
 * numeric cabin fields must be real JSON numbers.
 */
export const KeepRawValue = () => Transform(({ obj, key }) => (obj as Record<string, unknown>)[key]);

export class CabinConfigurationDto {
  @ApiProperty({ enum: CabinType, example: CabinType.Economy, description: 'One of the four fixed cabin categories.' })
  @IsEnum(CabinType, { message: `type must be one of: ${Object.values(CabinType).join(', ')}` })
  type!: CabinType;

  @ApiProperty({ example: 150, minimum: 1, description: 'Total seats in this cabin; a whole number greater than zero.' })
  @KeepRawValue()
  @IsInt({ message: 'totalSeats must be a whole number' })
  @Min(1, { message: 'totalSeats must be greater than zero' })
  totalSeats!: number;

  @ApiProperty({
    example: 45050,
    minimum: 1,
    description:
      'Price per seat as a whole number in minor units (e.g. cents) of the single platform currency (PAY-04); ' +
      '45050 means 450.50. No currency is accepted per cabin and no conversion is performed.',
  })
  @KeepRawValue()
  @IsInt({ message: 'price must be a whole number of minor currency units' })
  @Min(1, { message: 'price must be greater than zero' })
  price!: number;

  @ApiProperty({ example: 1, minimum: 0, description: 'Free checked baggage allowance, in bags (whole number, 0 allowed).' })
  @KeepRawValue()
  @IsInt({ message: 'freeBaggageAllowance must be a whole number of bags' })
  @Min(0, { message: 'freeBaggageAllowance must not be negative' })
  freeBaggageAllowance!: number;

  @ApiProperty({ example: 23, exclusiveMinimum: true, minimum: 0, description: 'Maximum weight per bag, in kilograms (> 0).' })
  @KeepRawValue()
  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: 'maxBaggageWeightKg must be a number of kilograms' })
  @IsPositive({ message: 'maxBaggageWeightKg must be greater than zero' })
  maxBaggageWeightKg!: number;
}

/** POST body: one to four cabins, saved together or not at all. */
export class ConfigureCabinsDto {
  @ApiProperty({ type: [CabinConfigurationDto], minItems: 1, maxItems: 4 })
  @IsArray()
  @ArrayMinSize(1, { message: 'cabins must contain at least one cabin' })
  @ArrayMaxSize(4, { message: 'cabins must contain at most four cabins (one per category)' })
  @ArrayUnique((cabin: CabinConfigurationDto) => cabin?.type, { message: 'cabins must not repeat a cabin category' })
  @ValidateNested({ each: true })
  @Type(() => CabinConfigurationDto)
  cabins!: CabinConfigurationDto[];
}
