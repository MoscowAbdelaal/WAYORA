import { Transform } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateItineraryDto {
  @ApiProperty({ example: 'Egypt winter trip', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title!: string;

  @ApiProperty({
    example: ['EG', 'AE'],
    description: 'ISO 3166-1 alpha-2 country codes.',
  })
  @Transform(({ value }) =>
    Array.isArray(value)
      ? value.map((country) =>
          typeof country === 'string' ? country.trim().toUpperCase() : country,
        )
      : value,
  )
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @Matches(/^[A-Z]{2}$/, {
    each: true,
    message: 'Each country must be a two-letter uppercase country code',
  })
  countries!: string[];

  @ApiProperty({ example: '2026-12-01', format: 'date-time' })
  @IsDateString()
  startDate!: string;
}
