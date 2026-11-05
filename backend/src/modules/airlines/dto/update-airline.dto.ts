import { Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, ValidateIf } from 'class-validator';
import {
  AIRLINE_CODE_PATTERN,
  normalizeAirlineCode,
  trimString,
} from './create-airline.dto';

/** Text fields of the multipart edit request; a replacement logo may be sent as the `files` part. */
export class UpdateAirlineDto {
  @ApiPropertyOptional({ example: 'EgyptAir' })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional({
    example: 'MS',
    minLength: 2,
    maxLength: 2,
    description: 'Two-character IATA airline code (letters or digits). Normalized to uppercase; must be unique.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(normalizeAirlineCode)
  @IsString()
  @Matches(AIRLINE_CODE_PATTERN, { message: 'code must be a two-character IATA airline code' })
  code?: string;
}
