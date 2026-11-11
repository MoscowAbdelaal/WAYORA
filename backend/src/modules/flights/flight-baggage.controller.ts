import { Body, Controller, Delete, Param, Put, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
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
import { BaggagePolicyDto } from '../airlines/dto/baggage-policy.dto';
import { ExtraBaggageRulesResponseDto } from '../airlines/dto/baggage-policy-response.dto';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { FlightBaggageService } from './flight-baggage.service';
import { FLIGHT_STATUS_CONFLICT_DOC } from './flight-status';

const COMMON_FORBIDDEN =
  "Not an airline moderator, another airline's flight, no assigned airline, or a deactivated airline.";

@ApiTags('Flights')
@Controller('flights/:id/cabins/:cabinId/baggage-policy')
export class FlightBaggageController {
  constructor(private readonly baggage: FlightBaggageService) {}

  @Put()
  @Authorize(UserRole.AirlineModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Override your airline's extra-baggage default for one cabin (FLT-08, airline moderators only)",
    description:
      'Replaces the cabin override: both fields are required. Same rules as the airline default: extraBagPrice is a ' +
      'whole number > 0 in minor units of the platform currency (PAY-04, server-assigned); maxExtraBagsPerPassenger is a ' +
      'whole number >= 0, where 0 means no extra bags. Extra bags always use the cabin\'s maxBaggageWeightKg. Only ' +
      'Scheduled flights can be configured. Returns the rules that now apply to the cabin.',
  })
  @ApiParam({ name: 'id', description: 'Flight ID.' })
  @ApiParam({ name: 'cabinId', description: 'Cabin ID.' })
  @ApiOkResponse({ type: ExtraBaggageRulesResponseDto, description: 'Effective rules for the cabin (source: cabin).' })
  @ApiBadRequestResponse({ description: 'Missing or invalid extraBagPrice / maxExtraBagsPerPassenger, or an unknown field.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: COMMON_FORBIDDEN })
  @ApiNotFoundResponse({ description: 'Flight or cabin not found.' })
  @ApiConflictResponse({ description: FLIGHT_STATUS_CONFLICT_DOC })
  @ApiServiceUnavailableResponse({ description: 'The database or platform currency is unavailable.' })
  setOverride(
    @Param('id') flightId: string,
    @Param('cabinId') cabinId: string,
    @Body() input: BaggagePolicyDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<ExtraBaggageRulesResponseDto> {
    return this.baggage.setCabinOverride(request.authUser, flightId, cabinId, input);
  }

  @Delete()
  @Authorize(UserRole.AirlineModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Remove a cabin's extra-baggage override so the airline default applies again (FLT-08)",
    description: 'Returns the rules that now apply: the airline default, or source "none" (no extra bags) if none is set.',
  })
  @ApiParam({ name: 'id', description: 'Flight ID.' })
  @ApiParam({ name: 'cabinId', description: 'Cabin ID.' })
  @ApiOkResponse({ type: ExtraBaggageRulesResponseDto, description: 'Effective rules for the cabin after removing the override.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: COMMON_FORBIDDEN })
  @ApiNotFoundResponse({ description: 'Flight or cabin not found.' })
  @ApiConflictResponse({ description: FLIGHT_STATUS_CONFLICT_DOC })
  @ApiServiceUnavailableResponse({ description: 'The database or platform currency is unavailable.' })
  clearOverride(
    @Param('id') flightId: string,
    @Param('cabinId') cabinId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<ExtraBaggageRulesResponseDto> {
    return this.baggage.clearCabinOverride(request.authUser, flightId, cabinId);
  }
}
