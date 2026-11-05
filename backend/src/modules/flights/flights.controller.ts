import { Body, Controller, Post, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { CreateFlightDto } from './dto/create-flight.dto';
import { FlightResponseDto } from './dto/flight-response.dto';
import { FlightsService } from './flights.service';

@ApiTags('Flights')
@Controller('flights')
export class FlightsController {
  constructor(private readonly flights: FlightsService) {}

  @Post()
  @Authorize(UserRole.AirlineModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Create a flight for your airline (FLT-03, airline moderators only)",
    description:
      "The flight is created for the authenticated moderator's assigned airline; an airline ID cannot be supplied. " +
      'Departure and arrival times are entered in each airport\'s local time (YYYY-MM-DDTHH:mm, no UTC offset), converted ' +
      "with the airport's IANA time zone, and stored in UTC. New flights are Scheduled. A flight number may be used " +
      "once per airline per departure date, where the date is the departure airport's local date.",
  })
  @ApiCreatedResponse({ type: FlightResponseDto, description: 'Flight created with status Scheduled.' })
  @ApiBadRequestResponse({
    description:
      'Field-level validation errors: missing/invalid fields, flight number not starting with your airline code, unknown ' +
      'or identical airports, invalid local date-time, a local time skipped or repeated by a daylight-saving change, ' +
      'a past departure, or an arrival not later than the departure in UTC.',
  })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({
    description:
      'Not an airline moderator, not assigned to an existing airline, or the assigned airline has been deactivated.',
  })
  @ApiConflictResponse({ description: 'Your airline already has this flight number on the same local departure date.' })
  @ApiServiceUnavailableResponse({ description: 'The database or airport reference data is unavailable.' })
  create(@Body() input: CreateFlightDto, @Req() request: AuthenticatedRequest): Promise<FlightResponseDto> {
    return this.flights.create(request.authUser, input);
  }
}
