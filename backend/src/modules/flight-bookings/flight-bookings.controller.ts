import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Patch,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiNotFoundResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiProduces,
} from '@nestjs/swagger';
import { Authorize } from '../authorization/authorize.decorator';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { assertEmailVerified } from '../auth/email-verification.util';
import { CreateFlightBookingDto } from './dto/create-flight-booking.dto';
import { FlightBookingService } from './flight-booking.service';
import { FlightBookingSummaryService } from './flight-booking-summary.service';
import { CreateFlightBookingSummaryDto } from './dto/create-flight-booking-summary.dto';
import {
  FlightBookingGroupsResponseDto,
  FlightBookingReadResponseDto,
} from './dto/flight-booking-read-response.dto';
import { FlightBookingReadService } from './flight-booking-read.service';
import { FlightBookingChangeService } from '../payments/flight-booking-change.service';
import { ChangeFlightBookingDto } from './dto/change-flight-booking.dto';
import { FlightETicketService } from './flight-eticket.service';

@ApiTags('Flight Bookings')
@Controller('flight-bookings')
export class FlightBookingsController {
  constructor(
    private readonly bookings: FlightBookingService,
    private readonly summaries: FlightBookingSummaryService,
    private readonly bookingReads: FlightBookingReadService,
    private readonly changes: FlightBookingChangeService,
    private readonly eTickets: FlightETicketService,
  ) {}

  @Patch(':id/change-flight')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Change one segment of a Confirmed flight booking with fare adjustment (FLT-27)' })
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'Printable retry key for the change request.' })
  @ApiOkResponse({ description: 'Change accepted, applied, or awaiting Stripe fare-difference payment.' })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse()
  changeFlight(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() input: ChangeFlightBookingDto,
  ) {
    assertEmailVerified(request.authUser);
    return this.changes.request(request.authUser, id, input.replacementFlightId, input.replacementCabinId, idempotencyKey ?? '', input.direction);
  }

  @Post(':id/change-flight/:changeId/verify')
  @HttpCode(HttpStatus.OK)
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Verify a hosted Stripe Checkout result for a flight change (FLT-27)' })
  @ApiOkResponse({ description: 'Returns the current verified flight-change status.' })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse()
  verifyFlightChange(
    @Req() request: AuthenticatedRequest,
    @Param('id') bookingId: string,
    @Param('changeId') changeId: string,
  ) {
    return this.changes.verify(request.authUser, bookingId, changeId);
  }

  @Get()
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'List the authenticated user’s flight bookings (FLT-25)',
  })
  @ApiOkResponse({
    type: FlightBookingGroupsResponseDto,
    description:
      'Bookings grouped as Upcoming, Past, and Cancelled. Empty groups are returned as empty arrays.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only registered users may list their flight bookings.',
  })
  @ApiServiceUnavailableResponse({
    description: 'Booking, flight, or airline data is unavailable.',
  })
  listOwn(
    @Req() request: AuthenticatedRequest,
  ): Promise<FlightBookingGroupsResponseDto> {
    return this.bookingReads.listOwnBookings(request.authUser);
  }

  @Get(':id')
  @Authorize(UserRole.RegisteredUser, UserRole.Administrator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Read a flight booking’s full details (FLT-25, ACC-11)',
  })
  @ApiParam({ name: 'id', description: 'Booking ID' })
  @ApiOkResponse({
    type: FlightBookingReadResponseDto,
    description:
      'Persisted booking, passenger, segment, cabin, and status details.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description:
      'Only registered users and administrators may read booking details.',
  })
  @ApiNotFoundResponse({
    description: 'Booking not found or it belongs to another registered user.',
  })
  @ApiServiceUnavailableResponse({
    description: 'Booking, flight, or airline data is unavailable.',
  })
  readOne(
    @Req() request: AuthenticatedRequest,
    @Param('id') bookingId: string,
  ): Promise<FlightBookingReadResponseDto> {
    return this.bookingReads.getBooking(request.authUser, bookingId);
  }

  @Get(':id/e-ticket')
  @Authorize(UserRole.RegisteredUser, UserRole.Administrator)
  @ApiCookieAuth('accessCookie')
  @ApiProduces('application/pdf')
  @ApiOperation({
    summary: 'Download a paid flight booking e-ticket (FLT-23)',
    description: 'Only the booking owner or an administrator may download an e-ticket. Pending, expired, or cancelled bookings do not have a valid ticket.',
  })
  @ApiOkResponse({ description: 'PDF e-ticket for the confirmed or completed booking.' })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse({ description: 'The booking has not been paid, or it is no longer valid for travel.' })
  async downloadETicket(
    @Req() request: AuthenticatedRequest,
    @Param('id') bookingId: string,
    @Res() response: Response,
  ): Promise<void> {
    const pdf = await this.eTickets.createTicket(request.authUser, bookingId);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', `attachment; filename="wayora-${bookingId}-e-ticket.pdf"`);
    response.setHeader('Cache-Control', 'private, no-store');
    response.send(pdf);
  }

  @Post('summary')
  @HttpCode(HttpStatus.OK)
  @Authorize(UserRole.RegisteredUser)
  @ApiOperation({
    summary: 'Preview a flight booking before payment (FLT-21)',
    description:
      'Validates the shared booking draft and returns flight, passenger, cabin, baggage, and server-calculated price details. ' +
      'This preview does not create a booking, reserve inventory, or start a payment hold.',
  })
  @ApiOkResponse({
    description: 'Server-calculated booking summary for review.',
  })
  @ApiBadRequestResponse({
    description:
      'The booking draft or passenger data is incomplete or invalid.',
  })
  @ApiConflictResponse({
    description:
      'A selected flight is no longer bookable or the round-trip pairing is invalid.',
  })
  @ApiServiceUnavailableResponse({
    description: 'Flight or currency data is unavailable.',
  })
  createSummary(@Body() input: CreateFlightBookingSummaryDto) {
    return this.summaries.createSummary(input);
  }

  @Post(['', 'hold'])
  @Authorize(UserRole.RegisteredUser)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Stable key for safely retrying this booking request (1–128 printable ASCII characters).',
  })
  @ApiOperation({
    summary: 'Create an idempotent flight seat hold (FLT-22)',
    description:
      'Creates one Pending Payment booking for the authenticated registered user. Send a stable Idempotency-Key for safe retries. ' +
      'A round-trip request reserves both segments atomically. Every hold expires after 10 minutes. Extra baggage and cabin prices ' +
      'are validated and snapshotted; payment processing is separate.',
  })
  @ApiCreatedResponse({
    description: 'Pending Payment booking and its passenger details.',
  })
  @ApiBadRequestResponse({
    description:
      'Idempotency-Key, passenger, flight or baggage input is invalid.',
  })
  @ApiConflictResponse({
    description:
      'Flight is not bookable, airline inactive or cabin has insufficient seats.',
  })
  @ApiServiceUnavailableResponse({
    description:
      'Database, flight inventory or platform currency is unavailable.',
  })
  create(
    @Req() request: AuthenticatedRequest,
    @Body() input: CreateFlightBookingDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    assertEmailVerified(request.authUser);
    if (!idempotencyKey)
      throw new BadRequestException(
        'A valid Idempotency-Key header is required',
      );
    return this.bookings.create(request.authUser.id, input, idempotencyKey);
  }
}
