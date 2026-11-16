import { ApiProperty } from '@nestjs/swagger';
import { FLIGHT_SCHEDULE_DOC, FlightScheduleDto } from './flight-schedule.dto';
import { CancellationPolicyResponseDto } from '../../airlines/dto/cancellation-policy-response.dto';
import { FlightSearchAirlineDto, FlightSearchCabinDto } from './flight-search-response.dto';

export class FlightDetailsPlaceDto {
  @ApiProperty({ example: 'cairo', description: 'Canonical city_id (Cities.csv).' })
  id!: string;

  @ApiProperty({ example: 'Cairo', description: 'Name from the seeded Cities.csv record.' })
  name!: string;
}

export class FlightDetailsCountryDto {
  @ApiProperty({ example: 'EG', description: 'Canonical country code (Countries.csv).' })
  code!: string;

  @ApiProperty({ example: 'Egypt', description: 'Name from the seeded Countries.csv record.' })
  name!: string;
}

export class FlightDetailsAirportDto {
  @ApiProperty({ example: 'CAI', description: 'Canonical iata_code (Airports.csv).' })
  iataCode!: string;

  @ApiProperty({ example: 'Cairo International Airport' })
  name!: string;

  @ApiProperty({ type: FlightDetailsPlaceDto })
  city!: FlightDetailsPlaceDto;

  @ApiProperty({ type: FlightDetailsCountryDto })
  country!: FlightDetailsCountryDto;
}

/** One end of the flight: the airport and the time there. */
export class FlightDetailsEndpointDto {
  @ApiProperty({ type: FlightDetailsAirportDto })
  airport!: FlightDetailsAirportDto;

  @ApiProperty({ example: '2026-12-01T12:30:00.000Z', description: 'Instant in UTC (ISO 8601).' })
  time!: string;

  @ApiProperty({ example: '2026-12-01T14:30', description: "Wall-clock time at this airport, converted with its seeded IANA time zone." })
  localTime!: string;

  @ApiProperty({ example: 'Africa/Cairo', description: "The airport's seeded IANA time zone." })
  timeZone!: string;

  @ApiProperty({ example: '+02:00', description: "The airport's UTC offset at that instant (includes daylight saving time)." })
  utcOffset!: string;
}

export class FlightDetailsCabinDto extends FlightSearchCabinDto {
  @ApiProperty({ example: false, description: 'True when availableSeats is 0. Sold-out cabins are still listed.' })
  soldOut!: boolean;
}

/**
 * Public flight details (FLT-17). Cabins reuse the FLT-11 search cabin shape (availableSeats = total - booked -
 * active held seats) plus soldOut; the policy is the airline's current FLT-09 policy.
 */
export class FlightDetailsResponseDto {
  @ApiProperty({ example: '6712f8a64ed426807929a789', description: 'Flight ID to pass to the booking step.' })
  flightId!: string;

  @ApiProperty({ example: 'MS777' })
  flightNumber!: string;

  @ApiProperty({ type: FlightSearchAirlineDto })
  airline!: FlightSearchAirlineDto;

  @ApiProperty({ type: FlightDetailsEndpointDto })
  departure!: FlightDetailsEndpointDto;

  @ApiProperty({ type: FlightDetailsEndpointDto })
  arrival!: FlightDetailsEndpointDto;

  @ApiProperty({ example: 315, description: 'Total duration in minutes: arrival time minus departure time, in UTC.' })
  durationMinutes!: number;

  @ApiProperty({ type: FlightScheduleDto, description: FLIGHT_SCHEDULE_DOC })
  schedule!: FlightScheduleDto;

  @ApiProperty({
    type: [FlightDetailsCabinDto],
    description: 'Every configured cabin in category order, including sold-out cabins (soldOut: true, availableSeats: 0).',
  })
  cabins!: FlightDetailsCabinDto[];

  @ApiProperty({
    type: CancellationPolicyResponseDto,
    description:
      "The airline's current cancellation policy (FLT-09). A tier { daysBeforeDeparture: N, refundPercentage: P } " +
      'means: cancelling N or more calendar days before departure (in the departure airport time zone) refunds P%; ' +
      'the highest qualifying tier applies, and below the lowest tier the refund is 0%. configured: false means no ' +
      'policy is set (0% refunds).',
  })
  cancellationPolicy!: CancellationPolicyResponseDto;
}
