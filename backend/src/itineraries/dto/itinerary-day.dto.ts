import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

export class CreateItineraryDayDto {
  @ApiProperty({ example: 'cairo', description: 'Exact canonical Cities.csv city_id.' })
  @Transform(({ obj, key }) => obj[key])
  @IsString()
  @IsNotEmpty()
  cityId!: string;

  @ApiPropertyOptional({ example: 'Visit the museum', default: '' })
  @Transform(({ obj, key }) => obj[key])
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  notes?: string;
}

export class UpdateItineraryDayDto extends PartialType(CreateItineraryDayDto, { skipNullProperties: false }) {}
