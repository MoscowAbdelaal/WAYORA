import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiPayloadTooLargeResponse,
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
import { HotelResponseDto } from './dto/hotel-response.dto';
import { UpdateHotelDto } from './dto/update-hotel.dto';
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
  constructor(private readonly hotels: HotelsService) {}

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
    summary: 'Retrieve a hotel profile (HTL-01 fields)',
    description:
      'Returns the stored HTL-01 profile with city and country names resolved from the seeded reference data. ' +
      'Check-in and check-out times and reviews belong to later hotel requirements and are not included.',
  })
  @ApiParam({ name: 'id', description: 'Hotel ID.' })
  @ApiOkResponse({ type: HotelResponseDto })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  @ApiServiceUnavailableResponse({ description: 'The database or reference data is unavailable.' })
  findOne(@Param('id') id: string): Promise<HotelResponseDto> {
    return this.hotels.findById(id);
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
}
