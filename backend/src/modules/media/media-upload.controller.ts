import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseEnumPipe,
  Post,
  Req,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiPayloadTooLargeResponse,
  ApiProduces,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiConsumes,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { AccessTokenGuard } from '../auth/access-token.guard';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { MediaEntityType, UploadedMediaFile } from './media.constants';
import { MediaFilesInterceptor } from './media-files.interceptor';
import { MediaUploadService } from './media-upload.service';

@ApiTags('Media')
@Controller('media')
export class MediaUploadController {
  constructor(private readonly media: MediaUploadService) {}

  @Post(':entityType/:entityId')
  @UseGuards(AccessTokenGuard)
  @UseInterceptors(new MediaFilesInterceptor())
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Upload images for an entity the authenticated user may manage (GEN-08)',
    description: 'Hotel and airline uploads require an administrator or the assigned provider moderator. Blog-post uploads require ownership of the post. Itinerary-activity uploads require ownership of the containing itinerary.',
  })
  @ApiParam({ name: 'entityType', enum: MediaEntityType })
  @ApiParam({ name: 'entityId', description: 'Identifier used by the owning feature for the associated entity.' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['files'],
      properties: {
        files: {
          type: 'array',
          maxItems: 5,
          items: { type: 'string', format: 'binary' },
          description: 'JPG/PNG images; maximum 5 MB each. Airline logos allow one file.',
        },
      },
    },
  })
  @ApiCreatedResponse({
    description: 'Images stored and associated with the specified entity.',
    schema: {
      example: {
        images: [{
          id: '6712f8a64ed426807929a123',
          entityType: 'hotel',
          entityId: 'hotel-id',
          mimeType: 'image/jpeg',
          size: 248120,
          url: 'http://localhost:4000/api/media/files/0193e35c-2a4a-7c10-8f8d-402f7731491a.jpg',
        }],
      },
    },
  })
  @ApiBadRequestResponse({ description: 'Missing images, unsupported image content, entity limit exceeded, or invalid entity ID.' })
  @ApiPayloadTooLargeResponse({ description: 'An image exceeds the 5 MB limit.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'The authenticated user does not have permission to upload media for this entity.' })
  @ApiNotFoundResponse({ description: 'The blog post or itinerary activity is unavailable to the authenticated user.' })
  @ApiServiceUnavailableResponse({ description: 'Database or server-side media storage is unavailable.' })
  upload(
    @Param('entityType', new ParseEnumPipe(MediaEntityType)) entityType: MediaEntityType,
    @Param('entityId') entityId: string,
    @UploadedFiles() files: UploadedMediaFile[],
    @Req() request: AuthenticatedRequest,
  ) {
    return this.media.uploadForActor(entityType, entityId, request.authUser, files);
  }

  @Get('files/:storageName')
  @ApiOperation({ summary: 'Retrieve an uploaded image by its generated filename (GEN-08)' })
  @ApiParam({ name: 'storageName', description: 'Generated media filename returned by the upload endpoint.' })
  @ApiProduces('image/jpeg', 'image/png')
  @ApiOkResponse({ description: 'Image bytes with the verified JPG or PNG content type.' })
  @ApiNotFoundResponse({ description: 'Image not found.' })
  @ApiServiceUnavailableResponse({ description: 'Media metadata or storage is unavailable.' })
  async read(@Param('storageName') storageName: string, @Res() response: Response) {
    const file = await this.media.read(storageName);
    response.setHeader('Content-Type', file.mimeType);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    response.send(file.buffer);
  }

  @Delete(':assetId')
  @UseGuards(AccessTokenGuard)
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Remove an image uploaded by the authenticated user (GEN-08)' })
  @ApiOkResponse({ schema: { example: { message: 'Image removed successfully' } } })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only the uploader may remove an image through this endpoint.' })
  @ApiNotFoundResponse({ description: 'Image not found.' })
  @ApiServiceUnavailableResponse({ description: 'Database or media storage is unavailable.' })
  remove(@Param('assetId') assetId: string, @Req() request: AuthenticatedRequest) {
    return this.media.remove(assetId, request.authUser.id);
  }
}
