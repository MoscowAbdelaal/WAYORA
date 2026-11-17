import { ApiProperty } from '@nestjs/swagger';
import { FLIGHT_SCHEDULE_DOC, FlightScheduleDto } from './flight-schedule.dto';
import { FLIGHT_STATUS_RULES_DOC, FlightStatus } from '../flight-status';

export class FlightResponseDto {
  @ApiProperty({ example: '6712f8a64ed426807929a789' })
  id!: string;

  @ApiProperty({ example: 'MS985' })
  flightNumber!: string;

  @ApiProperty({ example: '6712f8a64ed426807929a456', description: "The creating moderator's assigned airline." })
  airlineId!: string;

  @ApiProperty({ example: 'CAI' })
  departureAirport!: string;

  @ApiProperty({ example: 'LHR' })
  arrivalAirport!: string;

  @ApiProperty({ example: '2030-12-01T12:30:00.000Z', description: 'Stored departure instant (UTC, ISO 8601).' })
  departureTime!: string;

  @ApiProperty({ example: '2030-12-01T18:45:00.000Z', description: 'Stored arrival instant (UTC, ISO 8601).' })
  arrivalTime!: string;

  @ApiProperty({ example: '2030-12-01T14:30', description: 'Departure in the departure airport\'s local time.' })
  departureLocalTime!: string;

  @ApiProperty({ example: '2030-12-01T18:45', description: 'Arrival in the arrival airport\'s local time.' })
  arrivalLocalTime!: string;

  @ApiProperty({ type: FlightScheduleDto, description: FLIGHT_SCHEDULE_DOC })
  schedule!: FlightScheduleDto;

  @ApiProperty({
    enum: FlightStatus,
    example: FlightStatus.Scheduled,
    description: `Effective status at response time. ${FLIGHT_STATUS_RULES_DOC}`,
  })
  status!: FlightStatus;
}
