import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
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
  CancelHotelReservationDto,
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
    description:
      'Returns the refund percentage and amount for the whole confirmed reservation before the owner cancels it. ' +
      'The percentage is the hotel cancellation tier accepted at payment, applied to the full reservation total. ' +
      'The reservation can be quoted only before its UTC check-in date. This request does not change the reservation or release rooms.',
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
    description:
      'Cancels the owner\'s whole confirmed reservation. The body is empty because individual rooms cannot be cancelled. ' +
      'The reservation becomes Cancelled and every room it claimed is released in the same transaction. ' +
      'A positive refund is requested through the refund service. A zero refund creates no refund record. ' +
      'Repeating the request returns the original cancellation and does not create another refund.',
  })
  @ApiBody({ type: CancelHotelReservationDto, required: false })
  @ApiOkResponse({ type: BookingCancellationResultDto })
  @ApiBadRequestResponse({
    description:
      'The body contains a room id or another unknown field. The reservation is cancelled only as a whole.',
  })
  cancelHotel(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() _body: CancelHotelReservationDto,
  ) {
    return this.cancellations.cancel(
      request.authUser,
      PolicyBookingType.Hotel,
      id,
    );
  }
}

@ApiTags('Booking Cancellation')
@ApiCookieAuth('accessCookie')
@ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
@ApiForbiddenResponse({ description: 'Only hotel moderators may cancel reservations for their assigned hotel.' })
@ApiNotFoundResponse({ description: 'Reservation does not exist or belongs to a different hotel.' })
@ApiConflictResponse({ description: 'The reservation is not confirmed or has no matching verified payment.' })
@ApiServiceUnavailableResponse({ description: 'Reservation, inventory, or refund data is unavailable.' })
@Authorize(UserRole.HotelModerator)
@Controller('hotel-bookings')
export class HotelProviderCancellationController {
  constructor(private readonly cancellations: PaidBookingCancellationService) {}

  @Post(':id/provider-cancel')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Cancel a confirmed reservation as its assigned hotel moderator (GEN-11, PAY-03)',
    description:
      'Cancels the whole confirmed reservation, releases all claimed rooms, and requests a 100% refund through shared refund processing. ' +
      'The guest receives an in-app notification. Only the hotel moderator assigned to this reservation’s hotel may use this operation. ' +
      'Repeating a successful request returns the original result and does not create another refund or notification.',
  })
  @ApiOkResponse({ type: BookingCancellationResultDto })
  cancel(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ): Promise<BookingCancellationResultDto> {
    return this.cancellations.cancelHotelByProvider(
      {
        id: request.authUser.id,
        role: request.authUser.role,
        assignedProviderId: request.authUser.assignedProviderId ?? undefined,
      },
      id,
    );
  }
}
