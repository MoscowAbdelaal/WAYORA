import { Body, Controller, Get, Headers, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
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
import { assertEmailVerified } from '../auth/email-verification.util';
import { Authorize } from '../authorization/authorize.decorator';
import { CreateHotelReservationDto } from './dto/create-hotel-reservation.dto';
import { CreateHotelReviewDto, HotelReviewResponseDto } from './dto/hotel-review.dto';
import { HotelReservationDetailDto, HotelReservationGroupsDto } from './dto/hotel-reservation-detail.dto';
import { HotelReservationResponseDto } from './dto/hotel-reservation-response.dto';
import { ListHotelReservationsQueryDto } from './dto/list-hotel-reservations-query.dto';
import { HotelReservationReadService } from './hotel-reservation-read.service';
import { HotelReservationService } from './hotel-reservation.service';
import { HotelReviewService } from './hotel-review.service';

@ApiTags('Hotel Bookings')
@Controller('hotel-bookings')
export class HotelReservationController {
  constructor(
    private readonly reservations: HotelReservationService,
    private readonly reads: HotelReservationReadService,
    private readonly reviews: HotelReviewService,
  ) {}

  @Get()
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'List the authenticated user’s hotel reservations (HTL-20)',
    description:
      'Returns only reservations owned by the session user, grouped as Upcoming, Past, and Cancelled. ' +
      'A client-supplied user id is rejected. Each item keeps the stored status, reference, hotel, rooms, guests, dates, and total. ' +
      'Cancelled and Expired reservations are in Cancelled. Completed reservations, and any other reservation whose check-out date ' +
      'is today or earlier in UTC, are Past. The rest are Upcoming. Empty groups are empty arrays.',
  })
  @ApiOkResponse({ type: HotelReservationGroupsDto })
  @ApiBadRequestResponse({ description: 'A client-supplied user id or other unknown query field was sent.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only a registered user may list their reservations.' })
  @ApiServiceUnavailableResponse({ description: 'Hotel reservations are unavailable because the database is not configured.' })
  list(
    @Req() request: AuthenticatedRequest,
    @Query() _query: ListHotelReservationsQueryDto,
  ): Promise<HotelReservationGroupsDto> {
    return this.reads.listOwn(request.authUser);
  }

  @Get(':id')
  @Authorize(UserRole.RegisteredUser, UserRole.Administrator)
  @ApiCookieAuth('accessCookie')
  @ApiParam({ name: 'id', description: 'Reservation ID' })
  @ApiOperation({
    summary: 'Read one hotel reservation (HTL-20, ACC-11)',
    description:
      'A registered user can read a reservation they own. An administrator can read any reservation. ' +
      'Another user’s reservation, a missing id, and a malformed id all return 404.',
  })
  @ApiOkResponse({ type: HotelReservationDetailDto })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only a registered user or an administrator may read a reservation.' })
  @ApiNotFoundResponse({ description: 'Reservation not found, or it belongs to another registered user.' })
  @ApiServiceUnavailableResponse({ description: 'Hotel reservations are unavailable because the database is not configured.' })
  readOne(
    @Req() request: AuthenticatedRequest,
    @Param('id') reservationId: string,
  ): Promise<HotelReservationDetailDto> {
    return this.reads.getOne(request.authUser, reservationId);
  }

  @Post(':id/review')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Rate a completed reservation (HTL-23)',
    description:
      'The session user submits one whole-number rating from 1 to 5 for their own Completed reservation. ' +
      'Review text is optional and cannot exceed 1000 characters. A confirmed stay whose check-out date is today ' +
      'or earlier in UTC is completed first. A reservation that is not Completed is rejected. A second review for ' +
      'the same reservation is rejected, including when the reservation has several rooms. Another user\'s reservation ' +
      'returns 404. The hotel average is recalculated from the reviews.',
  })
  @ApiParam({ name: 'id', description: 'Reservation id.' })
  @ApiCreatedResponse({ type: HotelReviewResponseDto })
  @ApiBadRequestResponse({ description: 'The rating is not a whole number from 1 to 5, or the review is longer than 1000 characters.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only a registered user may review a reservation.' })
  @ApiNotFoundResponse({ description: 'Reservation not found, or it belongs to another user.' })
  @ApiConflictResponse({ description: 'The reservation is not Completed, or it already has a review.' })
  @ApiServiceUnavailableResponse({ description: 'Hotel reviews are unavailable because the database is not configured.' })
  createReview(
    @Req() request: AuthenticatedRequest,
    @Param('id') reservationId: string,
    @Body() dto: CreateHotelReviewDto,
  ): Promise<HotelReviewResponseDto> {
    return this.reviews.create(request.authUser, reservationId, dto);
  }

  @Post()
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiHeader({ name: 'Idempotency-Key', required: false, description: 'Reuse this key when retrying the same reservation request.' })
  @ApiOperation({
    summary: 'Hold one or more rooms in one hotel (HTL-16, HTL-18)',
    description:
      'Creates a Pending Payment reservation for the authenticated registered user. The user id is taken from the ' +
      'session. Rooms must belong to the same hotel and share one check-in and check-out. Each room is assigned ' +
      'adults and children aged 0 through 17. The reservation needs at least one adult, and no room may exceed its ' +
      'maximum occupancy. The total is the sum of each room\'s current nightly price multiplied by the nights in the ' +
      'half-open stay. A client total is rejected. All selected rooms are held together for 10 minutes. A conflicting ' +
      'confirmed stay, unexpired hold, block, or gap in availability rejects the whole request. Payment confirmation ' +
      'is separate and must not confirm this record before payment succeeds.',
  })
  @ApiCreatedResponse({ type: HotelReservationResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid dates, room ids, guest counts, occupancy, or a client-supplied total or user id.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only a registered user may create a reservation.' })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  @ApiConflictResponse({ description: 'A selected room is not free for the whole stay, or the hotel is deactivated.' })
  @ApiServiceUnavailableResponse({ description: 'The database, reference data, or platform currency is unavailable.' })
  create(
    @Req() request: AuthenticatedRequest,
    @Body() input: CreateHotelReservationDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<HotelReservationResponseDto> {
    assertEmailVerified(request.authUser);
    return this.reservations.create(request.authUser.id, input, idempotencyKey);
  }
}
