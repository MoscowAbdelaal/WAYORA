import { Body, Controller, Param, Post, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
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
import { FlightCabinsResponseDto } from './dto/cabin-response.dto';
import { ConfigureCabinsDto } from './dto/configure-cabins.dto';
import { FlightCabinsService } from './flight-cabins.service';

@ApiTags('Flights')
@Controller('flights/:id/cabins')
export class FlightCabinsController {
  constructor(private readonly cabins: FlightCabinsService) {}

  @Post()
  @Authorize(UserRole.AirlineModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Add cabin categories to your airline's flight (FLT-04, airline moderators only)",
    description:
      `Categories: ${Object.values(CabinType).join(', ')}; each at most once per flight. Seats are a whole number > 0; ` +
      'price is a whole number > 0 in minor units of the single platform currency (PAY-04); free baggage is a number ' +
      'of bags (>= 0); maximum weight per bag is in kilograms (> 0). All cabins in the request are saved together or ' +
      'not at all. Only Scheduled flights of an active airline can be configured.',
  })
  @ApiParam({ name: 'id', description: 'Flight ID.' })
  @ApiCreatedResponse({ type: FlightCabinsResponseDto, description: 'Cabins added; returns all cabins on the flight.' })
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
  @ApiConflictResponse({ description: 'A requested category already exists on the flight, or the flight is not Scheduled.' })
  @ApiServiceUnavailableResponse({ description: 'The database is not configured.' })
  addCabins(
    @Param('id') flightId: string,
    @Body() input: ConfigureCabinsDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<FlightCabinsResponseDto> {
    return this.cabins.addCabins(request.authUser, flightId, input);
  }
}
