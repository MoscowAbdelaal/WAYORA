import { Transform } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

export const AIRLINE_CODE_PATTERN = /^[A-Z0-9]{2}$/;

export const trimString = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
export const normalizeAirlineCode = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

/** Text fields of the multipart create request; the logo is sent as the `files` part. */
export class CreateAirlineDto {
  @ApiProperty({ example: 'EgyptAir' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({
    example: 'MS',
    minLength: 2,
    maxLength: 2,
    description: 'Two-character IATA airline code (letters or digits). Normalized to uppercase; must be unique.',
  })
  @Transform(normalizeAirlineCode)
  @IsString()
  @Matches(AIRLINE_CODE_PATTERN, { message: 'code must be a two-character IATA airline code' })
  code!: string;
}
