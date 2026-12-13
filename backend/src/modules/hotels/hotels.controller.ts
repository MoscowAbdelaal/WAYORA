import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiPayloadTooLargeResponse,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { MediaFilesInterceptor } from '../media/media-files.interceptor';
import type { UploadedMediaFile } from '../media/media.constants';
import { CreateHotelDto } from './dto/create-hotel.dto';
import { HotelDetailsQueryDto } from './dto/hotel-details-query.dto';
import { HotelDetailsResponseDto, HotelReviewItemResponseDto } from './dto/hotel-details-response.dto';
import { HotelPublicReviewsResponseDto } from './dto/hotel-public-reviews-response.dto';
import { ListHotelReviewsQueryDto } from './dto/list-hotel-reviews-query.dto';
import { HotelResponseDto } from './dto/hotel-response.dto';
import {
  HotelCancellationRefundDto,
  HotelPoliciesResponseDto,
  HotelRefundQueryDto,
  SetHotelPoliciesDto,
} from './dto/hotel-cancellation-policy.dto';
import { CreateHotelRoomDto } from './dto/create-hotel-room.dto';
import { HotelRoomResponseDto } from './dto/hotel-room-response.dto';
import { CreateHotelRoomAvailabilityDto } from './dto/create-hotel-room-availability.dto';
import { HotelRoomAvailabilityResponseDto } from './dto/hotel-room-availability-response.dto';
import { UpdateHotelRoomDto } from './dto/update-hotel-room.dto';
import { UpdateHotelRoomAvailabilityDto } from './dto/update-hotel-room-availability.dto';
import { HotelRoomStatusQueryDto } from './dto/hotel-room-status-query.dto';
import { HotelRoomStatusListResponseDto } from './dto/hotel-room-status-response.dto';
import { UpdateHotelDto } from './dto/update-hotel.dto';
import { AvailableHotelRoomsQueryDto } from './dto/available-hotel-rooms-query.dto';
import { AvailableHotelRoomsResponseDto } from './dto/available-hotel-rooms-response.dto';
import { HotelModeratorReservationListDto } from '../hotel-bookings/dto/hotel-moderator-reservation.dto';
import { ListHotelModeratorReservationsQueryDto } from '../hotel-bookings/dto/list-hotel-moderator-reservations-query.dto';
import { HotelModeratorReservationService } from '../hotel-bookings/hotel-moderator-reservation.service';
import { HotelRoomsService } from './hotel-rooms.service';
import { HotelAvailableRoomsService } from './hotel-available-rooms.service';
import { HotelCancellationPolicyService } from './hotel-cancellation-policy.service';
import { HotelsService } from './hotels.service';

const PHOTO_FILE_SCHEMA = {
  type: 'array',
  maxItems: 5,
  items: { type: 'string', format: 'binary' },
  description: 'Hotel photos (GEN-08): 1 to 5 JPG or PNG images, 5 MB each. Entity type hotel.',
};

const TEXT_PROPERTIES = {
  name: { type: 'string', example: 'Nile View Hotel' },
  address: { type: 'string', example: '12 Corniche El Nil' },
  cityId: { type: 'string', example: 'cairo', description: 'Exact canonical Cities.csv city_id.' },
  countryCode: { type: 'string', example: 'EG', description: 'Canonical Countries.csv code of that city.' },
  description: { type: 'string', example: 'A riverside hotel near downtown Cairo.' },
  starClassification: { type: 'integer', minimum: 1, maximum: 5, example: 4 },
  amenities: {
    type: 'string',
    example: '["Wi-Fi","Pool"]',
    description: 'JSON array of unique amenity labels, or repeated amenities fields.',
  },
};

@ApiTags('Hotels')
@Controller('hotels')
export class HotelsController {
  constructor(
    private readonly hotels: HotelsService,
    private readonly rooms: HotelRoomsService,
    private readonly cancellation: HotelCancellationPolicyService,
    private readonly availableRooms: HotelAvailableRoomsService,
    private readonly moderatorReservations: HotelModeratorReservationService,
  ) {}

  @Get('reviews/mine/:reviewId')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Read an owned hotel review, including a hidden review (GEN-10)' })
  @ApiParam({ name: 'reviewId', description: 'The owned review ID.' })
  @ApiOkResponse({ type: HotelReviewItemResponseDto })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only registered users may read their reviews.' })
  @ApiNotFoundResponse({ description: 'Review not found or not owned by the authenticated user.' })
  findOwnedReview(@Param('reviewId') reviewId: string, @Req() request: AuthenticatedRequest) {
    return this.hotels.findOwnedReview(reviewId, request.authUser);
  }

  @Post()
  @Authorize(UserRole.Administrator)
  @UseInterceptors(new MediaFilesInterceptor())
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Create a hotel profile (HTL-01, administrators only)',
    description:
      'Stores the name, address, canonical city and country, description, photos, star classification, and amenities. ' +
      'City and country must match seeded Cities.csv and Countries.csv records. Photos use the shared GEN-08 upload. ' +
      'Room management is not part of this endpoint.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'address', 'cityId', 'countryCode', 'description', 'starClassification', 'amenities', 'files'],
      properties: { ...TEXT_PROPERTIES, files: PHOTO_FILE_SCHEMA },
    },
  })
  @ApiCreatedResponse({ type: HotelResponseDto, description: 'Hotel profile created.' })
  @ApiBadRequestResponse({
    description:
      'Missing or invalid profile fields, a city or country that is not in the seeded reference data, a country that ' +
      'does not match the city, duplicate amenities, or photos that are missing or not JPG/PNG.',
  })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only administrators may create hotel profiles.' })
  @ApiPayloadTooLargeResponse({ description: 'A photo exceeds the 5 MB limit.' })
  @ApiServiceUnavailableResponse({ description: 'Database, reference data, or media storage is unavailable.' })
  create(
    @Body() input: CreateHotelDto,
    @UploadedFiles() files: UploadedMediaFile[] | undefined,
    @Req() request: AuthenticatedRequest,
  ): Promise<HotelResponseDto> {
    return this.hotels.create(request.authUser, input, files);
  }

  @Get(':id/reservations')
  @Authorize(UserRole.HotelModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'List reservations for the moderator’s assigned hotel (HTL-22)',
    description:
      'The hotel id must match the hotel stored on the authenticated moderator’s account. ' +
      'The list reads the current reservation status and guest assignments for each room, and includes the booking account display name only. ' +
      'It does not include the guest email or account id. An empty hotel returns an empty items array.',
  })
  @ApiParam({ name: 'id', description: "The moderator's assigned hotel ID." })
  @ApiOkResponse({ type: HotelModeratorReservationListDto })
  @ApiBadRequestResponse({ description: 'A client-supplied user id or other unknown query field was sent.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only the hotel moderator assigned to this hotel may list its reservations.' })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  @ApiServiceUnavailableResponse({ description: 'Hotel reservations are unavailable because the database is not configured.' })
  listReservations(
    @Req() request: AuthenticatedRequest,
    @Param('id') hotelId: string,
    @Query() _query: ListHotelModeratorReservationsQueryDto,
  ): Promise<HotelModeratorReservationListDto> {
    return this.moderatorReservations.list(request.authUser, hotelId);
  }

  @Get(':id/reviews')
  @ApiOperation({
    summary: 'List a hotel’s public ratings and reviews (HTL-24)',
    description:
      'Guests and registered users receive the hotel’s maintained average rating, the number of ratings, and one page of reviews. ' +
      'Reviews are newest first. page defaults to 1 and limit defaults to 10, with a maximum of 50. A hotel with no ratings ' +
      'returns a null average, a zero count, and an empty page. Each review includes reply as null until the assigned hotel moderator replies. ' +
      'The response does not include reservation or account details.',
  })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiOkResponse({ type: HotelPublicReviewsResponseDto })
  @ApiBadRequestResponse({ description: 'page or limit is not a whole number inside the allowed range, or an unknown query field was sent.' })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  @ApiServiceUnavailableResponse({ description: 'Hotel reviews are unavailable because the database is not configured.' })
  listReviews(
    @Param('id') hotelId: string,
    @Query() query: ListHotelReviewsQueryDto,
  ): Promise<HotelPublicReviewsResponseDto> {
    return this.hotels.listReviews(hotelId, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'View a hotel: profile, policy, reviews and stay availability (HTL-02, public)',
    description:
      'Returns the stored hotel profile, check-in and check-out times, cancellation tiers, average rating and reviews. ' +
      'Times, policy and reviews are empty when they have not been saved. Pass checkIn and checkOut (YYYY-MM-DD) to ask ' +
      'which rooms are free for the whole stay. Room results come from room management when that module is connected; ' +
      'otherwise the response says availability is unavailable instead of inventing rooms.',
  })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiQuery({ name: 'checkIn', required: false, example: '2026-12-01' })
  @ApiQuery({ name: 'checkOut', required: false, example: '2026-12-05' })
  @ApiOkResponse({ type: HotelDetailsResponseDto })
  @ApiBadRequestResponse({ description: 'Stay dates are incomplete, not real calendar dates, or check-out is not after check-in.' })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  @ApiServiceUnavailableResponse({ description: 'The database or reference data is unavailable.' })
  findOne(@Param('id') id: string, @Query() query: HotelDetailsQueryDto): Promise<HotelDetailsResponseDto> {
    return this.hotels.getDetails(id, query);
  }

  @Patch(':id')
  @Authorize(UserRole.HotelModerator)
  @UseInterceptors(new MediaFilesInterceptor())
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Edit your assigned hotel's profile (HTL-01, hotel moderators only)",
    description:
      "The hotel is matched against the authenticated moderator's persisted hotel assignment. " +
      'Send at least one field. A new photo set replaces the current photos only after GEN-08 validation succeeds.',
  })
  @ApiParam({ name: 'id', description: "The moderator's assigned hotel ID." })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { ...TEXT_PROPERTIES, files: PHOTO_FILE_SCHEMA },
    },
  })
  @ApiOkResponse({ type: HotelResponseDto, description: 'Updated hotel profile.' })
  @ApiBadRequestResponse({
    description: 'No fields provided, or invalid profile fields, city, country, amenities, or photos.',
  })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({
    description: "Not a hotel moderator, or the hotel is outside the moderator's assigned hotel.",
  })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  @ApiPayloadTooLargeResponse({ description: 'A photo exceeds the 5 MB limit.' })
  @ApiServiceUnavailableResponse({ description: 'Database, reference data, or media storage is unavailable.' })
  update(
    @Param('id') id: string,
    @Body() input: UpdateHotelDto,
    @UploadedFiles() files: UploadedMediaFile[] | undefined,
    @Req() request: AuthenticatedRequest,
  ): Promise<HotelResponseDto> {
    return this.hotels.update(request.authUser, id, input, files);
  }

  @Get(':id/policies/refund')
  @ApiOperation({
    summary: 'Calculate the cancellation refund percentage for a hotel (HTL-10, public)',
    description:
      'Uses the saved tiers and the supplied whole number of days remaining before check-in. ' +
      'The highest threshold that does not exceed that number applies. If none applies, the refund is 0%. ' +
      'This does not execute a Stripe refund.',
  })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiOkResponse({ type: HotelCancellationRefundDto })
  @ApiBadRequestResponse({ description: 'daysRemaining is missing or is not a whole number.' })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  refund(
    @Param('id') id: string,
    @Query() query: HotelRefundQueryDto,
  ): Promise<HotelCancellationRefundDto> {
    return this.cancellation.refundFor(id, query.daysRemaining);
  }

  @Get(':id/policies')
  @ApiOperation({
    summary: 'Read a hotel\'s standard times and cancellation tiers (HTL-09, HTL-10, public)',
  })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiOkResponse({ type: HotelPoliciesResponseDto })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  policies(@Param('id') id: string): Promise<HotelPoliciesResponseDto> {
    return this.policyView(id);
  }

  @Put(':id/policies')
  @Authorize(UserRole.HotelModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Set your hotel's standard times and cancellation tiers (HTL-09, HTL-10)",
    description:
      'Send checkInTime and checkOutTime to replace both clock times. Send tiers to replace the cancellation policy. ' +
      'Either group may be sent alone. Times are local HH:mm values. Each tier needs a unique whole-number ' +
      'daysBeforeCheckIn of at least 0 and a refundPercentage from 0 to 100 inclusive. An empty tier list refunds 0%.',
  })
  @ApiParam({ name: 'id', description: "The moderator's assigned hotel ID." })
  @ApiBody({ type: SetHotelPoliciesDto })
  @ApiOkResponse({ type: HotelPoliciesResponseDto, description: 'The hotel times and cancellation policy after the update.' })
  @ApiBadRequestResponse({ description: 'A time, threshold, or percentage is invalid, or a threshold is duplicated.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: "Not a hotel moderator, or the hotel is not the moderator's assigned hotel." })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  @ApiServiceUnavailableResponse({ description: 'The database is unavailable.' })
  async setPolicies(
    @Param('id') id: string,
    @Body() input: SetHotelPoliciesDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<HotelPoliciesResponseDto> {
    const hasTimes = input.checkInTime !== undefined || input.checkOutTime !== undefined;
    const hasTiers = input.tiers !== undefined;
    if (!hasTimes && !hasTiers) {
      throw new BadRequestException({
        message: ['Provide check-in and check-out times or cancellation tiers'],
        errors: [{ field: 'body', messages: ['Provide check-in and check-out times or cancellation tiers'] }],
      });
    }
    if (hasTimes) {
      await this.hotels.setStandardTimes(request.authUser, id, {
        checkInTime: input.checkInTime as string,
        checkOutTime: input.checkOutTime as string,
      });
    }
    if (hasTiers) await this.cancellation.replacePolicy(request.authUser, id, input.tiers ?? []);
    return this.policyView(id);
  }

  @Post(':id/rooms')
  @Authorize(UserRole.HotelModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Create a room for the assigned hotel (HTL-03)' })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiBody({ type: CreateHotelRoomDto })
  @ApiCreatedResponse({ type: HotelRoomResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid room fields.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only the assigned hotel moderator may create rooms.' })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  @ApiServiceUnavailableResponse({ description: 'The database or platform currency configuration/reference data is unavailable.' })
  @ApiOkResponse({ type: HotelRoomResponseDto })
  createRoom(
    @Param('id') id: string,
    @Body() input: CreateHotelRoomDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<HotelRoomResponseDto> {
    return this.rooms.create(request.authUser, id, input);
  }

  @Get(':id/rooms')
  @Authorize(UserRole.HotelModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'List rooms for the assigned hotel (HTL-03)' })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiOkResponse({ type: HotelRoomResponseDto, isArray: true })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only the assigned hotel moderator may list rooms.' })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  @ApiServiceUnavailableResponse({ description: 'The database or a stored room price uses a different currency from the platform.' })
  listRooms(@Param('id') id: string, @Req() request: AuthenticatedRequest): Promise<HotelRoomResponseDto[]> {
    return this.rooms.list(request.authUser, id);
  }

  @Get(':id/rooms/available')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List rooms a guest can choose for a stay (HTL-15, public)',
    description:
      'No authentication required. Uses the same full-stay availability rules as hotel search: the room must be ' +
      'active, bookable on every night, and not blocked or held by a Confirmed reservation or an unexpired ' +
      'Pending Payment hold. checkOut is exclusive, so the total stay price is pricePerNight multiplied by the ' +
      'number of nights. Dates are validated before any price is calculated. Omit roomIds to list every choosable ' +
      'room. Send one or more roomIds to price that selection; every selected room must qualify, and guests, when ' +
      'sent with roomIds, must fit their combined maximum occupancy. This response does not create a reservation ' +
      'or a payment hold. City and country names are resolved once from the hotel profile and the seeded reference ' +
      'data; they are not copied onto each room.',
  })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiOkResponse({ type: AvailableHotelRoomsResponseDto, description: 'Qualifying rooms, or an empty rooms array.' })
  @ApiBadRequestResponse({ description: 'Invalid stay dates, or a room selection that is unavailable or cannot fit the guests.' })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  @ApiServiceUnavailableResponse({ description: 'The database, reference data, or a stored room price using another currency is unavailable.' })
  roomsForStay(
    @Param('id') id: string,
    @Query() query: AvailableHotelRoomsQueryDto,
  ): Promise<AvailableHotelRoomsResponseDto> {
    return this.availableRooms.forStay(id, query);
  }

  @Patch(':id/rooms/:roomId')
  @Authorize(UserRole.HotelModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Edit room beds, occupancy, or future price (HTL-05)' })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiParam({ name: 'roomId', description: 'Room ID.' })
  @ApiBody({ type: UpdateHotelRoomDto })
  @ApiOkResponse({ type: HotelRoomResponseDto })
  @ApiBadRequestResponse({ description: 'At least one valid room field is required.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only the assigned hotel moderator may edit rooms.' })
  @ApiNotFoundResponse({ description: 'Hotel or room not found.' })
  @ApiServiceUnavailableResponse({ description: 'The platform currency is unavailable or the stored room price uses another currency.' })
  updateRoom(
    @Param('id') hotelId: string,
    @Param('roomId') roomId: string,
    @Body() input: UpdateHotelRoomDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<HotelRoomResponseDto> {
    return this.rooms.update(request.authUser, hotelId, roomId, input);
  }

  @Post(':id/rooms/:roomId/blocks')
  @Authorize(UserRole.HotelModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Block a room date range (HTL-06)', description: 'Uses half-open [startDate, endDate) dates. Confirmed reservations and active Pending Payment holds cannot be blocked.' })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiParam({ name: 'roomId', description: 'Room ID.' })
  @ApiBody({ type: CreateHotelRoomAvailabilityDto })
  @ApiCreatedResponse({ type: HotelRoomAvailabilityResponseDto })
  @ApiBadRequestResponse({ description: 'Dates must be valid YYYY-MM-DD values and endDate must be after startDate.' })
  @ApiConflictResponse({ description: 'Dates overlap a Confirmed reservation, active Pending Payment hold, or existing block.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only the assigned hotel moderator may manage this room.' })
  @ApiNotFoundResponse({ description: 'Hotel or room not found.' })
  @ApiServiceUnavailableResponse({ description: 'Hotel reservation checks are unavailable.' })
  blockRoomDates(
    @Param('id') hotelId: string,
    @Param('roomId') roomId: string,
    @Body() input: CreateHotelRoomAvailabilityDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<HotelRoomAvailabilityResponseDto> {
    return this.rooms.blockDates(request.authUser, hotelId, roomId, input);
  }

  @Patch(':id/rooms/:roomId/deactivate')
  @Authorize(UserRole.HotelModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Deactivate a room (HTL-06)', description: 'A room with a Confirmed reservation or active Pending Payment hold cannot be deactivated. Deactivated rooms are excluded from stay availability.' })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiParam({ name: 'roomId', description: 'Room ID.' })
  @ApiOkResponse({ type: HotelRoomResponseDto })
  @ApiConflictResponse({ description: 'The room has an active reservation or changed state during the request.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only the assigned hotel moderator may manage this room.' })
  @ApiNotFoundResponse({ description: 'Hotel or room not found.' })
  @ApiServiceUnavailableResponse({ description: 'Hotel reservation checks are unavailable.' })
  deactivateRoom(
    @Param('id') hotelId: string,
    @Param('roomId') roomId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<HotelRoomResponseDto> {
    return this.rooms.deactivate(request.authUser, hotelId, roomId);
  }

  @Delete(':id/rooms/:roomId')
  @Authorize(UserRole.HotelModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Delete a room with no reservation history (HTL-06)' })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiParam({ name: 'roomId', description: 'Room ID.' })
  @ApiOkResponse({ description: 'Room deleted.' })
  @ApiConflictResponse({ description: 'The room has reservation history or an active reservation.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only the assigned hotel moderator may manage this room.' })
  @ApiNotFoundResponse({ description: 'Hotel or room not found.' })
  @ApiServiceUnavailableResponse({ description: 'Hotel reservation checks are unavailable.' })
  async deleteRoom(
    @Param('id') hotelId: string,
    @Param('roomId') roomId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    await this.rooms.delete(request.authUser, hotelId, roomId);
  }

  @Post(':id/rooms/:roomId/availability')
  @Authorize(UserRole.HotelModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Add a non-overlapping bookable period to a room (HTL-04)' })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiParam({ name: 'roomId', description: 'Room ID.' })
  @ApiBody({ type: CreateHotelRoomAvailabilityDto })
  @ApiCreatedResponse({ type: HotelRoomAvailabilityResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid dates or end date is not after start date.' })
  @ApiConflictResponse({ description: 'The period overlaps an existing period.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only the assigned hotel moderator may manage availability.' })
  @ApiNotFoundResponse({ description: 'Hotel or room not found.' })
  addRoomAvailability(
    @Param('id') hotelId: string,
    @Param('roomId') roomId: string,
    @Body() input: CreateHotelRoomAvailabilityDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<HotelRoomAvailabilityResponseDto> {
    return this.rooms.addAvailability(request.authUser, hotelId, roomId, input);
  }

  @Get(':id/rooms/:roomId/availability')
  @Authorize(UserRole.HotelModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'List bookable periods for a room (HTL-04)' })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiParam({ name: 'roomId', description: 'Room ID.' })
  @ApiOkResponse({ type: HotelRoomAvailabilityResponseDto })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only the assigned hotel moderator may view availability.' })
  @ApiNotFoundResponse({ description: 'Hotel or room not found.' })
  getRoomAvailability(
    @Param('id') hotelId: string,
    @Param('roomId') roomId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<HotelRoomAvailabilityResponseDto> {
    return this.rooms.availability(request.authUser, hotelId, roomId);
  }

  @Patch(':id/rooms/:roomId/availability')
  @Authorize(UserRole.HotelModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Replace a room availability-period set (HTL-05)' })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiParam({ name: 'roomId', description: 'Room ID.' })
  @ApiBody({ type: UpdateHotelRoomAvailabilityDto })
  @ApiOkResponse({ type: HotelRoomAvailabilityResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid or reversed availability period.' })
  @ApiConflictResponse({ description: 'Periods overlap each other or a room block, or availability would be removed from dates with a confirmed reservation.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only the assigned hotel moderator may edit availability.' })
  @ApiNotFoundResponse({ description: 'Hotel or room not found.' })
  updateRoomAvailability(
    @Param('id') hotelId: string,
    @Param('roomId') roomId: string,
    @Body() input: UpdateHotelRoomAvailabilityDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<HotelRoomAvailabilityResponseDto> {
    return this.rooms.replaceAvailability(request.authUser, hotelId, roomId, input);
  }

  @Get(':id/availability')
  @Authorize(UserRole.HotelModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Inspect room status for a date range (HTL-08)', description: 'Returns Available, Booked (with booking reference), or Blocked for every room. Active means Confirmed or Pending Payment with an unexpired hold.' })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiQuery({ name: 'startDate', required: true, example: '2026-06-01', description: 'Inclusive range start.' })
  @ApiQuery({ name: 'endDate', required: true, example: '2026-06-05', description: 'Exclusive range end.' })
  @ApiOkResponse({ type: HotelRoomStatusListResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid or reversed date range.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only the assigned hotel moderator may inspect room status.' })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  @ApiServiceUnavailableResponse({ description: 'The hotel reservation status integration is unavailable.' })
  getRoomStatus(
    @Param('id') hotelId: string,
    @Query() query: HotelRoomStatusQueryDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<HotelRoomStatusListResponseDto> {
    return this.rooms.status(request.authUser, hotelId, query);
  }

  private async policyView(id: string): Promise<HotelPoliciesResponseDto> {
    const [times, cancellationPolicy] = await Promise.all([
      this.hotels.standardTimes(id),
      this.cancellation.readPolicy(id),
    ]);
    return { ...times, cancellationPolicy };
  }
}
