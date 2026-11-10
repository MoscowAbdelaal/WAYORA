import { Body, Controller, Get, Param, Put, Req } from '@nestjs/common';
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
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { AirlineCancellationPolicyService } from './airline-cancellation-policy.service';
import { CancellationPolicyResponseDto } from './dto/cancellation-policy-response.dto';
import { CancellationPolicyDto } from './dto/cancellation-policy.dto';

@ApiTags('Airlines')
@Controller('airlines/:id/cancellation-policy')
export class AirlineCancellationPolicyController {
  constructor(private readonly policies: AirlineCancellationPolicyService) {}

  @Put()
  @Authorize(UserRole.AirlineModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Set your airline's cancellation policy tiers (FLT-09, assigned airline moderator only)",
    description:
      'Replaces the whole policy: send the complete tier list (an empty list means every cancellation refunds 0%). ' +
      'Each tier has a unique whole-number daysBeforeDeparture (>= 0) and a refundPercentage from 0 to 100 inclusive ' +
      '(decimals allowed). Tiers are stored sorted by threshold. When a booking is cancelled, the tier with the highest ' +
      'threshold that does not exceed the days remaining applies; if none does, the refund is 0%. Days remaining are ' +
      "calendar days between the cancellation date and the departure date in the departure airport's IANA time zone. " +
      'Each save increments the policy version; existing bookings keep the policy snapshot they accepted.',
  })
  @ApiParam({ name: 'id', description: "The moderator's assigned airline ID." })
  @ApiOkResponse({ type: CancellationPolicyResponseDto, description: 'The saved policy with its new version.' })
  @ApiBadRequestResponse({
    description: 'Field-level errors per tier (e.g. tiers.1.refundPercentage): invalid or duplicate thresholds, percentages outside 0-100, missing tiers.',
  })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({
    description: "Not an airline moderator, the airline is not the moderator's assigned airline, or it is deactivated.",
  })
  @ApiNotFoundResponse({ description: 'Airline not found.' })
  @ApiConflictResponse({ description: 'The policy was saved by another request at the same time.' })
  @ApiServiceUnavailableResponse({ description: 'The database is not configured.' })
  setPolicy(
    @Param('id') airlineId: string,
    @Body() input: CancellationPolicyDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<CancellationPolicyResponseDto> {
    return this.policies.setPolicy(request.authUser, airlineId, input);
  }

  @Get()
  @ApiOperation({ summary: "Retrieve an airline's cancellation policy (FLT-09)" })
  @ApiParam({ name: 'id', description: 'Airline ID.' })
  @ApiOkResponse({ type: CancellationPolicyResponseDto, description: 'configured: false and no tiers until a policy is saved.' })
  @ApiNotFoundResponse({ description: 'Airline not found.' })
  getPolicy(@Param('id') airlineId: string): Promise<CancellationPolicyResponseDto> {
    return this.policies.getPolicy(airlineId);
  }
}
