import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseEnumPipe,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { BookingPolicyService } from './booking-policy.service';
import {
  AcceptBookingPoliciesDto,
  FlightBookingPolicyReviewDto,
  HotelBookingPolicyReviewDto,
  PolicyAcceptanceReceiptDto,
  PolicyBookingType,
} from './dto/booking-policies.dto';

@ApiTags('Payments')
@ApiCookieAuth('accessCookie')
@ApiExtraModels(FlightBookingPolicyReviewDto, HotelBookingPolicyReviewDto)
@ApiParam({ name: 'type', enum: PolicyBookingType })
@ApiParam({ name: 'id', description: 'Flight booking or hotel reservation ID' })
@ApiUnauthorizedResponse({
  description: 'Authentication is missing or invalid.',
})
@ApiForbiddenResponse({
  description: 'Only registered users may review and accept booking policies.',
})
@ApiNotFoundResponse({
  description: 'The booking is missing or belongs to another user.',
})
@ApiServiceUnavailableResponse({
  description: 'Booking policy storage is unavailable.',
})
@Authorize(UserRole.RegisteredUser)
@Controller('bookings/:type/:id')
export class BookingPoliciesController {
  constructor(private readonly policies: BookingPolicyService) {}

  @Get('policies')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Read provider policies for an active booking hold (PAY-02)',
  })
  @ApiOkResponse({
    schema: {
      oneOf: [
        { $ref: getSchemaPath(FlightBookingPolicyReviewDto) },
        { $ref: getSchemaPath(HotelBookingPolicyReviewDto) },
      ],
    },
  })
  @ApiBadRequestResponse({ description: 'Unknown booking type.' })
  @ApiConflictResponse({
    description:
      'The hold has closed or the booked provider data is unavailable.',
  })
  getPolicies(
    @Req() request: AuthenticatedRequest,
    @Param('type', new ParseEnumPipe(PolicyBookingType))
    type: PolicyBookingType,
    @Param('id') id: string,
  ) {
    return this.policies.getPolicies(request.authUser, type, id);
  }

  @Post('accept-policies')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Record explicit acceptance of the reviewed provider policies (PAY-02)',
  })
  @ApiOkResponse({
    type: PolicyAcceptanceReceiptDto,
    description: 'Timestamped acceptance receipt.',
  })
  @ApiBadRequestResponse({
    description: 'Invalid booking type, confirmation, or revision format.',
  })
  @ApiConflictResponse({
    description:
      'The revision is stale, the hold has closed or provider data is unavailable.',
  })
  acceptPolicies(
    @Req() request: AuthenticatedRequest,
    @Param('type', new ParseEnumPipe(PolicyBookingType))
    type: PolicyBookingType,
    @Param('id') id: string,
    @Body() input: AcceptBookingPoliciesDto,
  ) {
    return this.policies.acceptPolicies(request.authUser, type, id, input);
  }
}
