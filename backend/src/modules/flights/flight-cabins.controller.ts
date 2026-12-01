import { Body, Controller, Param, Patch, Post, Req } from '@nestjs/common';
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
import { CabinType } from './cabin-type';
import { FlightCabinsResponseDto, UpdatedCabinResponseDto } from './dto/cabin-response.dto';
import { ConfigureCabinsDto } from './dto/configure-cabins.dto';
import { UpdateCabinDto } from './dto/update-cabin.dto';
import { FlightCabinsService } from './flight-cabins.service';
import { FLIGHT_STATUS_CONFLICT_DOC } from './flight-status';

@ApiTags('Flights')
@Controller('flights/:id/cabins')
export class FlightCabinsController {
  constructor(private readonly cabins: FlightCabinsService) {}

  @Patch(':cabinId')
  @Authorize(UserRole.AirlineModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Edit a cabin's seat count and/or price on your airline's Scheduled flight (FLT-05, airline moderators only)",
    description:
      'Editable fields: totalSeats (whole number > 0) and price (whole number > 0, minor units of the configured platform currency, ' +
      'PAY-04). The response includes the currency code. The seat count can never go below the seats already booked plus currently held; expired holds do not ' +
      'count. The check and the save are a single atomic update. Price changes apply to new bookings only and never ' +
      'change existing bookings. Category and baggage allowance are not editable.',
  })
  @ApiParam({ name: 'id', description: 'Flight ID.' })
  @ApiParam({ name: 'cabinId', description: 'Cabin ID returned when the cabin was configured.' })
  @ApiOkResponse({ type: UpdatedCabinResponseDto, description: 'Updated cabin with its booked and held seat counts.' })
  @ApiBadRequestResponse({ description: 'No field provided, an invalid value, or a non-editable field.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({
    description: "Not an airline moderator, another airline's flight, no assigned airline, or a deactivated airline.",
  })
  @ApiNotFoundResponse({ description: 'Flight or cabin not found.' })
  @ApiConflictResponse({
    description: `${FLIGHT_STATUS_CONFLICT_DOC} Also: the new seat count is below the seats already booked plus held.`,
  })
  @ApiServiceUnavailableResponse({ description: 'The database or platform currency configuration/reference data is unavailable, or a stored cabin uses a different currency.' })
  updateCabin(
    @Param('id') flightId: string,
    @Param('cabinId') cabinId: string,
    @Body() input: UpdateCabinDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<UpdatedCabinResponseDto> {
    return this.cabins.updateCabin(request.authUser, flightId, cabinId, input);
  }

  @Post()
  @Authorize(UserRole.AirlineModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Add cabin categories to your airline's flight (FLT-04, airline moderators only)",
    description:
      `Categories: ${Object.values(CabinType).join(', ')}; each at most once per flight. Seats are a whole number > 0; ` +
      'price is a whole number > 0 in minor units of the configured platform currency (PAY-04); the response includes its currency code. Free baggage is a number ' +
      'of bags (>= 0); maximum weight per bag is in kilograms (> 0). All cabins in the request are saved together or ' +
      'not at all. Only Scheduled flights of an active airline can be configured.',
  })
  @ApiParam({ name: 'id', description: 'Flight ID.' })
  @ApiCreatedResponse({ type: FlightCabinsResponseDto, description: 'Cabins added; returns all cabins and their configured platform currency.' })
  @ApiBadRequestResponse({
    description:
      'Field-level validation errors: unknown category, a category repeated in the request, or invalid seats, price, ' +
      'baggage allowance, or weight. Nothing is saved.',
  })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({
    description:
      "Not an airline moderator, the flight belongs to another airline, the moderator has no airline, or the airline is deactivated.",
  })
  @ApiNotFoundResponse({ description: 'Flight not found.' })
  @ApiConflictResponse({ description: `${FLIGHT_STATUS_CONFLICT_DOC} Also: a requested category already exists on the flight.` })
  @ApiServiceUnavailableResponse({ description: 'The database or platform currency configuration/reference data is unavailable, or a stored cabin uses a different currency.' })
  addCabins(
    @Param('id') flightId: string,
    @Body() input: ConfigureCabinsDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<FlightCabinsResponseDto> {
    return this.cabins.addCabins(request.authUser, flightId, input);
  }
}
