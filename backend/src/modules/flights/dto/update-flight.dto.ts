import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, Matches, ValidateIf } from 'class-validator';
import { LOCAL_DATE_TIME_PATTERN } from '../airport-time';

const LOCAL_TIME_MESSAGE = '$property must be an airport-local date-time in the format YYYY-MM-DDTHH:mm, without a UTC offset';

/**
 * Editable flight schedule fields (FLT-05). Airports can change only before any booking exists; when changing
 * either airport, both airport-local date-times must also be submitted for revalidation in the new zones.
 */
export class UpdateFlightDto {
  @ApiPropertyOptional({ example: 'CAI', description: 'New seeded departure airport IATA code. Only editable before any booking exists.' })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  departureAirport?: string;

  @ApiPropertyOptional({ example: 'LHR', description: 'New seeded arrival airport IATA code. Only editable before any booking exists.' })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  arrivalAirport?: string;

  @ApiPropertyOptional({
    example: '2030-12-01T15:00',
    pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$',
    description:
      'New departure in the departure airport\'s local time (YYYY-MM-DDTHH:mm, no offset). Must be in the future and ' +
      'before the arrival (the existing arrival if not also sent), compared in UTC.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @Matches(LOCAL_DATE_TIME_PATTERN, { message: LOCAL_TIME_MESSAGE })
  departureTime?: string;

  @ApiPropertyOptional({
    example: '2030-12-01T19:15',
    pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$',
    description:
      'New arrival in the arrival airport\'s local time (YYYY-MM-DDTHH:mm, no offset). Must be after the departure ' +
      '(the existing departure if not also sent), compared in UTC.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @Matches(LOCAL_DATE_TIME_PATTERN, { message: LOCAL_TIME_MESSAGE })
  arrivalTime?: string;
}
