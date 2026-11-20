import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { AccessTokenGuard } from '../auth/access-token.guard';
import { RequireVerifiedEmail } from '../auth/require-verified-email.decorator';
import { CreateBookingDto } from './dto/create-booking.dto';
import { BookingResponseDto } from './dto/booking-response.dto';
import { BookingsService } from './bookings.service';

@ApiTags('Bookings')
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post()
  @RequireVerifiedEmail()
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Create a flight reservation (verified users only)',
    description:
      'Creates a reservation for an existing scheduled flight. Email verification is enforced by the backend. ' +
      'New reservations remain PendingPayment because payment processing is not part of this module.',
  })
  @ApiCreatedResponse({ type: BookingResponseDto, description: 'Flight reservation created.' })
  @ApiBadRequestResponse({ description: 'Invalid flight ID or passenger count.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Verify your email address before completing a booking.' })
  @ApiNotFoundResponse({ description: 'The requested flight does not exist.' })
  @ApiConflictResponse({ description: 'The flight is not scheduled, has departed, or cannot be booked.' })
  @ApiServiceUnavailableResponse({ description: 'Booking or flight storage is unavailable.' })
  create(
    @Body() input: CreateBookingDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<BookingResponseDto> {
    return this.bookings.create(request.authUser.id, input);
  }

  @Get('me')
  @UseGuards(AccessTokenGuard)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'List the authenticated user’s bookings' })
  @ApiOkResponse({
    type: BookingResponseDto,
    isArray: true,
    description: 'The user’s reservations. Returns an empty array when there are no bookings.',
    schema: {
      example: [],
    },
  })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiServiceUnavailableResponse({ description: 'Booking storage is unavailable.' })
  listMine(@Req() request: AuthenticatedRequest): Promise<BookingResponseDto[]> {
    return this.bookings.listMine(request.authUser.id);
  }
}
