import { Body, Controller, Get, Param, Put, Req } from '@nestjs/common';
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
import { AirlineBaggagePolicyService } from './airline-baggage-policy.service';
import { AirlineBaggagePolicyResponseDto } from './dto/baggage-policy-response.dto';
import { BaggagePolicyDto } from './dto/baggage-policy.dto';

@ApiTags('Airlines')
@Controller('airlines/:id/baggage-policy')
export class AirlineBaggagePolicyController {
  constructor(private readonly policies: AirlineBaggagePolicyService) {}

  @Put()
  @Authorize(UserRole.AirlineModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Set your airline's default extra-baggage policy (FLT-08, assigned airline moderator only)",
    description:
      'Replaces the whole airline-wide default: both fields are required. extraBagPrice is a whole number > 0 in minor ' +
      'units of the single platform currency (PAY-04); the currency is assigned by the server, never accepted, and never ' +
      'converted. maxExtraBagsPerPassenger is a whole number >= 0, where 0 means no extra bags may be added. Each extra ' +
      "bag's weight limit is inherited from its cabin's maxBaggageWeightKg. Individual cabins can override this default " +
      'with PUT /api/flights/{id}/cabins/{cabinId}/baggage-policy.',
  })
  @ApiParam({ name: 'id', description: "The moderator's assigned airline ID." })
  @ApiOkResponse({ type: AirlineBaggagePolicyResponseDto, description: 'The saved default policy.' })
  @ApiBadRequestResponse({ description: 'Missing or invalid extraBagPrice / maxExtraBagsPerPassenger, or an unknown field.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({
    description: "Not an airline moderator, the airline is not the moderator's assigned airline, or it is deactivated.",
  })
  @ApiNotFoundResponse({ description: 'Airline not found.' })
  @ApiServiceUnavailableResponse({ description: 'The database or platform currency is unavailable.' })
  setDefault(
    @Param('id') airlineId: string,
    @Body() input: BaggagePolicyDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<AirlineBaggagePolicyResponseDto> {
    return this.policies.setDefault(request.authUser, airlineId, input);
  }

  @Get()
  @ApiOperation({ summary: "Retrieve an airline's default extra-baggage policy (FLT-08)" })
  @ApiParam({ name: 'id', description: 'Airline ID.' })
  @ApiOkResponse({ type: AirlineBaggagePolicyResponseDto, description: 'configured: false when no default has been set.' })
  @ApiNotFoundResponse({ description: 'Airline not found.' })
  @ApiServiceUnavailableResponse({ description: 'The database or platform currency is unavailable.' })
  getDefault(@Param('id') airlineId: string): Promise<AirlineBaggagePolicyResponseDto> {
    return this.policies.getDefault(airlineId);
  }
}
