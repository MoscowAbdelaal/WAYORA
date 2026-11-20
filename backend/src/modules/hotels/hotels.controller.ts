import {
  Body,
  Controller,
  Get,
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
import { HotelDetailsResponseDto } from './dto/hotel-details-response.dto';
import { HotelResponseDto } from './dto/hotel-response.dto';
import { HotelStandardTimesDto, SetHotelStandardTimesDto } from './dto/hotel-standard-times.dto';
import { CreateHotelRoomDto } from './dto/create-hotel-room.dto';
import { HotelRoomResponseDto } from './dto/hotel-room-response.dto';
import { CreateHotelRoomAvailabilityDto } from './dto/create-hotel-room-availability.dto';
import { HotelRoomAvailabilityResponseDto } from './dto/hotel-room-availability-response.dto';
import { UpdateHotelRoomDto } from './dto/update-hotel-room.dto';
import { UpdateHotelRoomAvailabilityDto } from './dto/update-hotel-room-availability.dto';
import { HotelRoomStatusQueryDto } from './dto/hotel-room-status-query.dto';
import { HotelRoomStatusListResponseDto } from './dto/hotel-room-status-response.dto';
import { UpdateHotelDto } from './dto/update-hotel.dto';
import { HotelRoomsService } from './hotel-rooms.service';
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
  constructor(private readonly hotels: HotelsService, private readonly rooms: HotelRoomsService) {}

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

  @Put(':id/policies')
  @Authorize(UserRole.HotelModerator)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Set your hotel's standard check-in and check-out times (HTL-09)",
    description:
      'Replaces both times. Each value is a local clock time HH:mm from 00:00 through 23:59, with no seconds or offset. ' +
      'Check-out may be earlier than check-in. Cancellation tiers are not accepted here. ' +
      'Booking summaries and payment policy displays read the saved times from the hotel record.',
  })
  @ApiParam({ name: 'id', description: "The moderator's assigned hotel ID." })
  @ApiBody({ type: SetHotelStandardTimesDto })
  @ApiOkResponse({ type: HotelStandardTimesDto, description: 'The saved standard times.' })
  @ApiBadRequestResponse({ description: 'A time is missing or is not HH:mm.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: "Not a hotel moderator, or the hotel is not the moderator's assigned hotel." })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  @ApiServiceUnavailableResponse({ description: 'The database is unavailable.' })
  setStandardTimes(
    @Param('id') id: string,
    @Body() input: SetHotelStandardTimesDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<HotelStandardTimesDto> {
    return this.hotels.setStandardTimes(request.authUser, id, input);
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
  listRooms(@Param('id') id: string, @Req() request: AuthenticatedRequest): Promise<HotelRoomResponseDto[]> {
    return this.rooms.list(request.authUser, id);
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
  updateRoom(
    @Param('id') hotelId: string,
    @Param('roomId') roomId: string,
    @Body() input: UpdateHotelRoomDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<HotelRoomResponseDto> {
    return this.rooms.update(request.authUser, hotelId, roomId, input);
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
  @ApiConflictResponse({ description: 'Submitted availability periods overlap.' })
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
  @ApiOperation({ summary: 'Inspect room status for a date range (HTL-08)' })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiQuery({ name: 'startDate', required: true, example: '2026-06-01', description: 'Inclusive range start.' })
  @ApiQuery({ name: 'endDate', required: true, example: '2026-06-05', description: 'Exclusive range end.' })
  @ApiOkResponse({ type: HotelRoomStatusListResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid or reversed date range.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only the assigned hotel moderator may inspect room status.' })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  getRoomStatus(
    @Param('id') hotelId: string,
    @Query() query: HotelRoomStatusQueryDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<HotelRoomStatusListResponseDto> {
    return this.rooms.status(request.authUser, hotelId, query);
  }
}
