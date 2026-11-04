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
  ApiConflictResponse,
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
import { AirlinesService } from './airlines.service';
import { AirlineResponseDto } from './dto/airline-response.dto';
import { CreateAirlineDto } from './dto/create-airline.dto';
import { UpdateAirlineDto } from './dto/update-airline.dto';

const LOGO_FILE_SCHEMA = {
  type: 'array',
  maxItems: 1,
  items: { type: 'string', format: 'binary' },
  description: 'Airline logo (GEN-08): exactly one JPG or PNG image, maximum 5 MB.',
};

@ApiTags('Airlines')
@Controller('airlines')
export class AirlinesController {
  constructor(private readonly airlines: AirlinesService) {}

  @Post()
  @Authorize(UserRole.Administrator)
  @UseInterceptors(new MediaFilesInterceptor())
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Create an airline profile with its logo (FLT-01, administrators only)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'code', 'files'],
      properties: {
        name: { type: 'string', example: 'EgyptAir' },
        code: { type: 'string', example: 'MS', description: 'Two-character IATA airline code; unique.' },
        files: LOGO_FILE_SCHEMA,
      },
    },
  })
  @ApiCreatedResponse({ type: AirlineResponseDto, description: 'Airline profile created.' })
  @ApiBadRequestResponse({ description: 'Missing or invalid name, code, or logo (missing, more than one, not JPG/PNG).' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only administrators may create airline profiles.' })
  @ApiConflictResponse({ description: 'An airline with this code already exists.' })
  @ApiPayloadTooLargeResponse({ description: 'The logo exceeds the 5 MB limit.' })
  @ApiServiceUnavailableResponse({ description: 'Database or media storage is unavailable.' })
  create(
    @Body() input: CreateAirlineDto,
    @UploadedFiles() files: UploadedMediaFile[] | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.airlines.create(request.authUser, input, files);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Retrieve an airline profile (FLT-01)' })
  @ApiParam({ name: 'id', description: 'Airline ID.' })
  @ApiOkResponse({ type: AirlineResponseDto })
  @ApiNotFoundResponse({ description: 'Airline not found.' })
  @ApiServiceUnavailableResponse({ description: 'The database is not configured.' })
  findOne(@Param('id') id: string) {
    return this.airlines.findById(id);
  }

  @Patch(':id')
  @Authorize(UserRole.AirlineModerator)
  @UseInterceptors(new MediaFilesInterceptor())
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Edit your airline's profile: name, code, and/or logo (FLT-01, assigned airline moderator only)",
    description:
      "The airline is matched against the authenticated moderator's persisted airline assignment. " +
      'Send at least one field. A new logo replaces the current one only after it passes GEN-08 validation.',
  })
  @ApiParam({ name: 'id', description: "The moderator's assigned airline ID." })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string', example: 'EgyptAir' },
        code: { type: 'string', example: 'MS', description: 'Two-character IATA airline code; unique.' },
        files: LOGO_FILE_SCHEMA,
      },
    },
  })
  @ApiOkResponse({ type: AirlineResponseDto, description: 'Updated airline profile.' })
  @ApiBadRequestResponse({ description: 'No fields provided, or invalid name, code, or logo.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Not an airline moderator, or the airline is not the moderator\'s assigned airline.' })
  @ApiNotFoundResponse({ description: 'Airline not found.' })
  @ApiConflictResponse({ description: 'Another airline already uses this code.' })
  @ApiPayloadTooLargeResponse({ description: 'The logo exceeds the 5 MB limit.' })
  @ApiServiceUnavailableResponse({ description: 'Database or media storage is unavailable.' })
  update(
    @Param('id') id: string,
    @Body() input: UpdateAirlineDto,
    @UploadedFiles() files: UploadedMediaFile[] | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.airlines.update(request.authUser, id, input, files);
  }
}
