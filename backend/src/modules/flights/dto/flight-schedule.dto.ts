import { ApiProperty } from '@nestjs/swagger';

/** Swagger text describing the GEN-06 date-time convention, shared by every flight response. */
export const FLIGHT_SCHEDULE_DOC =
  'Flight times (GEN-06): `schedule.departure` is local to the departure airport and `schedule.arrival` to the ' +
  'arrival airport. Each has `utc` (ISO 8601 UTC instant, e.g. `2030-12-01T12:30:00Z`), `local` (ISO 8601 local ' +
  'date-time with the UTC offset in effect at that instant, daylight saving included, e.g. ' +
  '`2030-12-01T14:30:00+02:00`) and `timeZone` (the airport\'s IANA zone from Airports.csv, e.g. `Africa/Cairo`). ' +
  '`durationMinutes` = arrival instant - departure instant, so it is correct across time zones and DST changes; a ' +
  'local arrival clock time earlier than the local departure time is normal for westbound flights.';

export class FlightTimePointDto {
  @ApiProperty({ example: '2030-12-01T12:30:00Z', description: 'UTC instant, ISO 8601.' })
  utc!: string;

  @ApiProperty({
    example: '2030-12-01T14:30:00+02:00',
    nullable: true,
    type: String,
    description:
      "Local date-time at this airport with its UTC offset at that instant. Null only in list responses when the airport's " +
      'reference time zone is missing or invalid (single-flight responses return 503 instead).',
  })
  local!: string | null;

  @ApiProperty({
    example: 'Africa/Cairo',
    nullable: true,
    type: String,
    description: "The airport's IANA time zone from the seeded Airports.csv; null under the same condition as `local`.",
  })
  timeZone!: string | null;
}

/** The GEN-06 date-time convention, identical in every flight response. */
export class FlightScheduleDto {
  @ApiProperty({ type: FlightTimePointDto, description: 'Departure, local to the departure airport.' })
  departure!: FlightTimePointDto;

  @ApiProperty({ type: FlightTimePointDto, description: 'Arrival, local to the arrival airport.' })
  arrival!: FlightTimePointDto;

  @ApiProperty({ example: 315, description: 'Arrival instant minus departure instant, in whole minutes.' })
  durationMinutes!: number;
}
