import { Body, Controller, HttpCode, HttpStatus, Param, Patch, Post, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { CancelFlightDto } from './dto/cancel-flight.dto';
import { CreateFlightDto } from './dto/create-flight.dto';
import { FlightCancellationResponseDto } from './dto/flight-cancellation-response.dto';
import { FlightResponseDto } from './dto/flight-response.dto';
import { FlightScheduleUpdateResponseDto } from './dto/flight-schedule-update-response.dto';
import { UpdateFlightDto } from './dto/update-flight.dto';
import { FlightCancellationService } from './flight-cancellation.service';
import { FlightEditingService } from './flight-editing.service';
import { FLIGHT_STATUS_CONFLICT_DOC, FLIGHT_STATUS_RULES_DOC } from './flight-status';
import { FlightsService } from './flights.service';

@ApiTags('Flights')
@Controller('flights')
export class FlightsController {
  constructor(
    private readonly flights: FlightsService,
    private readonly editing: FlightEditingService,
    private readonly cancellation: FlightCancellationService,
  ) {}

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
  @ApiServiceUnavailableResponse({ description: 'The database or airport reference data is unavailable, or booking history cannot be checked for a route change.' })
  create(@Body() input: CreateFlightDto, @Req() request: AuthenticatedRequest): Promise<FlightResponseDto> {
    return this.flights.create(request.authUser, input);
  }

  @Patch(':id')
  @Authorize(UserRole.AirlineModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Edit your airline's Scheduled flight (FLT-05, airline moderators only)",
    description:
      'Editable fields: departureTime and arrivalTime, entered in each airport\'s local time (YYYY-MM-DDTHH:mm, no ' +
      'UTC offset) and stored in UTC. Airports may be changed only before any booking exists; route changes require ' +
      'both local date-times to be supplied again. Flight number, airline and status are not editable. When one time is ' +
      'sent it is validated against the stored other time: the departure must be in the future and the arrival later ' +
      'than the departure in UTC; a new local departure date must not duplicate the flight number for your airline. ' +
      'When a time actually changes, owners of Confirmed bookings receive an in-app schedule-change notification after ' +
      'the change is saved. Cabin prices and seat counts are edited with PATCH /api/flights/{id}/cabins/{cabinId}. ' +
      'The status itself is never editable (sending it returns 400).\n\n' + FLIGHT_STATUS_RULES_DOC,
  })
  @ApiParam({ name: 'id', description: 'Flight ID.' })
  @ApiOkResponse({ type: FlightScheduleUpdateResponseDto, description: 'Saved schedule and notification summary.' })
  @ApiBadRequestResponse({
    description:
      'Field-level validation errors: no schedule or airport change provided, invalid airport or local date-time, ' +
      'route change without both times, identical airports, a time skipped or repeated by a daylight-saving change, ' +
      'a past departure, an arrival not later than the departure, or a non-editable field.',
  })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({
    description: "Not an airline moderator, another airline's flight, no assigned airline, or a deactivated airline.",
  })
  @ApiNotFoundResponse({ description: 'Flight not found.' })
  @ApiConflictResponse({
    description: `${FLIGHT_STATUS_CONFLICT_DOC} Also: airport changes are prohibited once any booking exists, the flight number already exists on the new local date, or the schedule changed concurrently.`,
  })
  @ApiServiceUnavailableResponse({ description: 'The database or airport reference data is unavailable.' })
  updateSchedule(
    @Param('id') id: string,
    @Body() input: UpdateFlightDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<FlightScheduleUpdateResponseDto> {
    return this.editing.updateSchedule(request.authUser, id, input);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Authorize(UserRole.AirlineModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Cancel your airline's Scheduled flight (FLT-06, airline moderators only)",
    description:
      'Requires {"confirmCancellation": true}. This cannot be undone. In one transaction the flight becomes Cancelled ' +
      '(only once, even under competing requests), every Confirmed booking becomes Cancelled with a 100% refund requested ' +
      'through PAY-03 (at most one refund per booking), and pending seat holds are released (Pending Payment bookings ' +
      'become Expired). Cancelled flights are excluded from search and cannot receive new holds or bookings. After the ' +
      'cancellation is saved, the owner of each affected booking receives an in-app notification. Only flights whose ' +
      'departure time is still in the future can be cancelled.\n\n' + FLIGHT_STATUS_RULES_DOC,
  })
  @ApiParam({ name: 'id', description: 'Flight ID.' })
  @ApiOkResponse({ type: FlightCancellationResponseDto, description: 'Flight cancelled; booking, refund, hold and notification summary.' })
  @ApiBadRequestResponse({ description: 'confirmCancellation is missing or not true, or the body has unknown fields.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({
    description: "Not an airline moderator, another airline's flight, no assigned airline, or a deactivated airline.",
  })
  @ApiNotFoundResponse({ description: 'Flight not found.' })
  @ApiConflictResponse({
    description: `${FLIGHT_STATUS_CONFLICT_DOC} A flight whose departure time has passed cannot be cancelled. Also: the flight was cancelled by a competing request.`,
  })
  @ApiServiceUnavailableResponse({
    description: 'The database, airport reference data, platform currency, or flight-booking integration is unavailable.',
  })
  cancel(
    @Param('id') id: string,
    @Body() _input: CancelFlightDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<FlightCancellationResponseDto> {
    return this.cancellation.cancel(request.authUser, id);
  }
}
