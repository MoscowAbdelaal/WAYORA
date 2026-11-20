import {
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import {
  BookingCancellationQuoteDto,
  BookingCancellationResultDto,
} from './dto/booking-cancellation.dto';
import { PolicyBookingType } from './dto/booking-policies.dto';
import { PaidBookingCancellationService } from './paid-booking-cancellation.service';

@ApiTags('Booking Cancellation')
@ApiCookieAuth('accessCookie')
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@ApiNotFoundResponse({
  description: 'Booking does not exist or belongs to a different user.',
})
@ApiConflictResponse({
  description:
    'The booking is ineligible for cancellation or has no matching verified payment and policy.',
})
@ApiServiceUnavailableResponse({
  description: 'Booking, currency, or policy data is unavailable.',
})
@Authorize(UserRole.RegisteredUser)
@Controller()
export class PaidBookingCancellationController {
  constructor(private readonly cancellations: PaidBookingCancellationService) {}

  @Get('flight-bookings/:id/cancellation-quote')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Preview an owned flight cancellation refund (FLT-26, PAY-03)',
  })
  @ApiOkResponse({ type: BookingCancellationQuoteDto })
  quoteFlight(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.cancellations.quote(
      request.authUser,
      PolicyBookingType.Flight,
      id,
    );
  }

  @Post('flight-bookings/:id/cancel')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Cancel a confirmed flight booking before departure (FLT-26, PAY-03)',
  })
  @ApiOkResponse({ type: BookingCancellationResultDto })
  cancelFlight(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.cancellations.cancel(
      request.authUser,
      PolicyBookingType.Flight,
      id,
    );
  }

  @Get('hotel-bookings/:id/cancellation-quote')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Preview an owned hotel cancellation refund (HTL-21, PAY-03)',
  })
  @ApiOkResponse({ type: BookingCancellationQuoteDto })
  quoteHotel(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.cancellations.quote(
      request.authUser,
      PolicyBookingType.Hotel,
      id,
    );
  }

  @Post('hotel-bookings/:id/cancel')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Cancel a confirmed reservation before its check-in date (HTL-21, PAY-03)',
  })
  @ApiOkResponse({ type: BookingCancellationResultDto })
  cancelHotel(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.cancellations.cancel(
      request.authUser,
      PolicyBookingType.Hotel,
      id,
    );
  }
}
