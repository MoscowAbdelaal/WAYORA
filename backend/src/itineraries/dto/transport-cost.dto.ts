import { Transform } from 'class-transformer';
import { IsMongoId, IsNotEmpty, IsNumber, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { ApiProperty, PartialType } from '@nestjs/swagger';

export class CreateTransportCostDto {
  @ApiProperty({ example: 'Train', maxLength: 50, description: 'Nonempty transport mode; no fixed mode catalog is defined.' })
  @Transform(({ obj, key }) => typeof obj[key] === 'string' ? obj[key].trim() : obj[key])
  @IsString() @IsNotEmpty() @MaxLength(50) mode!: string;

  @ApiProperty({ example: 'cairo', description: 'Canonical Cities.csv origin city_id.' })
  @Transform(({ obj, key }) => obj[key])
  @IsString() @IsNotEmpty() fromCityId!: string;

  @ApiProperty({ example: 'alexandria', description: 'Canonical Cities.csv destination city_id.' })
  @Transform(({ obj, key }) => obj[key])
  @IsString() @IsNotEmpty() toCityId!: string;

  @ApiProperty({ type: Number, minimum: 0, maximum: 999999999.99, multipleOf: 0.01, example: 125.50,
    description: 'Original decimal amount in the selected currency, not minor units. No conversion.' })
  @Transform(({ obj, key }) => obj[key])
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 }) @Min(0) @Max(999999999.99) amount!: number;

  @ApiProperty({ example: 'EGP', description: 'Currency from seeded Countries.csv; normalized to uppercase, independent of city currencies.' })
  @Transform(({ obj, key }) => typeof obj[key] === 'string' ? obj[key].trim().toUpperCase() : obj[key])
  @IsString() @Matches(/^[A-Z]{3}$/) currency!: string;

  @ApiProperty({ description: 'Stable day _id belonging to this itinerary.' })
  @Transform(({ obj, key }) => obj[key])
  @IsMongoId() dayId!: string;
}

export class UpdateTransportCostDto extends PartialType(CreateTransportCostDto, { skipNullProperties: false }) {}

export class TransportCostResponseDto extends CreateTransportCostDto {
  @ApiProperty() _id!: string;
}
