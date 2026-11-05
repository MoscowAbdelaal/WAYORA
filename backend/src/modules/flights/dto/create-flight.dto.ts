import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';
import { LOCAL_DATE_TIME_PATTERN } from '../airport-time';
import { IsAirportCode } from '../validators/is-airport-code.decorator';

const LOCAL_TIME_MESSAGE = '$property must be an airport-local date-time in the format YYYY-MM-DDTHH:mm, without a UTC offset';

/** Flight creation input (FLT-03). The airline is never accepted from the client. */
export class CreateFlightDto {
  @ApiProperty({
    example: 'MS985',
    description: "Your airline's two-character code followed by 1-4 digits. Normalized to uppercase.",
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Matches(/^[A-Z0-9]{2}\d{1,4}$/, {
    message: 'flightNumber must be the airline code followed by 1-4 digits (e.g. MS985)',
  })
  flightNumber!: string;

  @ApiProperty({ example: 'CAI', description: 'IATA code of a predefined airport (see GET /api/airports).' })
  @IsAirportCode()
  departureAirport!: string;

  @ApiProperty({ example: 'LHR', description: 'IATA code of a predefined airport; must differ from departureAirport.' })
  @IsAirportCode()
  arrivalAirport!: string;

  @ApiProperty({
    example: '2030-12-01T14:30',
    pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$',
    description:
      'Departure in the local time of the departure airport (YYYY-MM-DDTHH:mm, no offset). Converted to UTC with ' +
      "the airport's IANA time zone. Must be in the future. Times skipped or repeated by a daylight-saving change are rejected.",
  })
  @IsString()
  @Matches(LOCAL_DATE_TIME_PATTERN, { message: LOCAL_TIME_MESSAGE })
  departureTime!: string;

  @ApiProperty({
    example: '2030-12-01T18:45',
    pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$',
    description:
      'Arrival in the local time of the arrival airport (YYYY-MM-DDTHH:mm, no offset). Must be later than the ' +
      'departure when both are compared in UTC.',
  })
  @IsString()
  @Matches(LOCAL_DATE_TIME_PATTERN, { message: LOCAL_TIME_MESSAGE })
  arrivalTime!: string;
}
