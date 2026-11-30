import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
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
import { AirlineFlightsService } from './airline-flights.service';
import { ListAirlineFlightsQueryDto } from './dto/list-airline-flights-query.dto';
import { ManagedFlightDto, ManagedFlightListResponseDto } from './dto/managed-flight-response.dto';
import { FLIGHT_SCHEDULE_DOC } from './dto/flight-schedule.dto';

const ACCESS_DOC =
  'Airline moderators only. The airline is the one in the moderator assignment stored on the account; no airline ID ' +
  'is accepted. Every status is included (Scheduled, Cancelled, Departed; FLT-30), so moderators can see flights that ' +
  'search hides.';
const FORBIDDEN_DOC =
  'Not an airline moderator, not assigned to an existing airline, or the assigned airline has been deactivated.';
const CABINS_DOC =
  'Each cabin includes bookedSeats, heldSeats (unexpired holds only) and seatsRemaining, the floor that a seat-count ' +
  'edit cannot go below (FLT-05), and `extraBaggage`: the FLT-08 rules in force (the cabin override, else the airline ' +
  'default, else none).';

/**
 * The airline moderator's own flights for the flight-management screens (#236). Registered before
 * FlightDetailsController so that `mine` is never read as a flight `:id`.
 */
@ApiTags('Flights')
@Controller('flights')
export class AirlineFlightsController {
  constructor(private readonly airlineFlights: AirlineFlightsService) {}

  @Get('mine')
  @Authorize(UserRole.AirlineModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "List your airline's flights (airline moderators only; GEN-05 paginated)",
    description:
      `${ACCESS_DOC}\n\nSorted by departure time, latest first. Page size 10 by default (maximum 50).\n\n${CABINS_DOC}\n\n` +
      FLIGHT_SCHEDULE_DOC,
  })
  @ApiOkResponse({ type: ManagedFlightListResponseDto, description: "A page of your airline's flights." })
  @ApiBadRequestResponse({ description: 'page or limit is not a whole number in range.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: FORBIDDEN_DOC })
  @ApiServiceUnavailableResponse({ description: 'The database is unavailable.' })
  list(@Query() query: ListAirlineFlightsQueryDto, @Req() request: AuthenticatedRequest): Promise<ManagedFlightListResponseDto> {
    return this.airlineFlights.list(request.authUser, query);
  }

  @Get('mine/:id')
  @Authorize(UserRole.AirlineModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "View one of your airline's flights in any status (airline moderators only)",
    description: `${ACCESS_DOC}\n\n${CABINS_DOC}\n\n${FLIGHT_SCHEDULE_DOC}`,
  })
  @ApiParam({ name: 'id', description: 'Flight ID.' })
  @ApiOkResponse({ type: ManagedFlightDto, description: 'The flight with cabin inventory.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: FORBIDDEN_DOC })
  @ApiNotFoundResponse({ description: 'Flight not found: unknown or malformed ID, or a flight of another airline (same response).' })
  @ApiServiceUnavailableResponse({ description: "The database is unavailable, or an airport's reference time zone is missing or invalid." })
  get(@Param('id') id: string, @Req() request: AuthenticatedRequest): Promise<ManagedFlightDto> {
    return this.airlineFlights.get(request.authUser, id);
  }
}
