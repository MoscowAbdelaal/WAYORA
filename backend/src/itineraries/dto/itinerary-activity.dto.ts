import { Transform } from 'class-transformer';
import { IsNotEmpty, IsNumber, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

export class CreateItineraryActivityDto {
  @ApiProperty({ maxLength: 100, example: 'Visit the museum' })
  @Transform(({ obj, key }) => typeof obj[key] === 'string' ? obj[key].trim() : obj[key])
  @IsString() @IsNotEmpty() @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({ maxLength: 2000, default: '' })
  @Transform(({ obj, key }) => obj[key])
  @ValidateIf((_object, value) => value !== undefined)
  @IsString() @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '09:30', description: 'Local day time HH:mm; null clears it.' })
  @Transform(({ obj, key }) => obj[key])
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsString() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  time?: string | null;

  @ApiPropertyOptional({ type: Number, minimum: 0, maximum: 999999999.99, multipleOf: 0.01, nullable: true,
    example: 12.50, description: 'Decimal amount, up to two decimal places. Requires costCurrency; null clears amount and currency. Conversion belongs to ITN-18.' })
  @Transform(({ obj, key }) => obj[key])
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 }) @Min(0) @Max(999999999.99)
  cost?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'EGP', description: 'Seeded currency required with a priced activity, including zero cost.' })
  @Transform(({ obj, key }) => typeof obj[key] === 'string' ? obj[key].trim().toUpperCase() : obj[key])
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsString() @Matches(/^[A-Z]{3}$/)
  costCurrency?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'att-1', description: 'Canonical Attractions.csv attraction_id matching the day city. Null unlinks it.' })
  @Transform(({ obj, key }) => obj[key])
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsString() @IsNotEmpty()
  attractionId?: string | null;
}

export class UpdateItineraryActivityDto extends PartialType(CreateItineraryActivityDto, { skipNullProperties: false }) {}

export class ItineraryActivityResponseDto {
  @ApiProperty() _id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() description!: string;
  @ApiPropertyOptional({ type: String, nullable: true, example: '09:30' }) time?: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 0, maximum: 999999999.99, multipleOf: 0.01,
    description: 'Original decimal activity amount, included under Activities in its source currency.' }) cost?: number | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Original seeded currency; missing on legacy priced activities until explicitly supplied.' }) costCurrency?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Stable canonical attraction_id, not a copied reference name/city.' }) attractionId?: string | null;
}
