import { Controller, Delete, Get, Param, Post, Req, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { ApiBadRequestResponse, ApiBody, ApiConsumes, ApiCookieAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiPayloadTooLargeResponse, ApiServiceUnavailableResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../modules/auth/access-token.guard';
import { Authorize } from '../modules/authorization/authorize.decorator';
import { MediaEntityType, UploadedMediaFile } from '../modules/media/media.constants';
import { MediaFilesInterceptor } from '../modules/media/media-files.interceptor';
import { MediaUploadService } from '../modules/media/media-upload.service';

@ApiTags('Itinerary activity images')
@ApiCookieAuth('accessCookie')
@ApiUnauthorizedResponse({ description: 'Authentication required.' })
@ApiNotFoundResponse({ description: 'Activity missing or not owned; image missing or belongs to a different activity.' })
@ApiServiceUnavailableResponse({ description: 'Database or shared file storage unavailable.' })
@Controller('activities/:id/images')
export class ItineraryActivityImagesController {
  constructor(private readonly media: MediaUploadService) {}

  @Post()
  @Authorize()
  @UseInterceptors(new MediaFilesInterceptor())
  @ApiOperation({ summary: 'Attach JPG/PNG images to an owned activity (ITN-12, GEN-08)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['files'], properties: {
    files: { type: 'array', minItems: 1, maxItems: 5, items: { type: 'string', format: 'binary' }, description: 'Up to five images per activity in total; maximum 5 MiB each.' },
  } } })
  @ApiCreatedResponse({ description: 'Images persisted in shared media_assets, associated by canonical activity ID; response {images:[{id,entityType,entityId,mimeType,size,url}]}.' })
  @ApiBadRequestResponse({ description: 'Missing files, invalid JPG/PNG content or MIME, wrong file field or five-image limit exceeded.' })
  @ApiPayloadTooLargeResponse({ description: 'An image exceeds 5 MiB.' })
  upload(@Param('id') id: string, @UploadedFiles() files: UploadedMediaFile[], @Req() request: AuthenticatedRequest) {
    return this.media.upload(MediaEntityType.ItineraryActivity, id, request.authUser.id, files);
  }

  @Get()
  @Authorize()
  @ApiOperation({ summary: 'List persisted images for an owned activity (ITN-12)' })
  @ApiOkResponse({ description: 'Current ready shared-media references and URLs, ordered by slot; {images:[]} if none.' })
  list(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.media.listForEntity(MediaEntityType.ItineraryActivity, id, request.authUser.id);
  }

  @Delete(':imageId')
  @Authorize()
  @ApiOperation({ summary: 'Remove an image belonging to this owned activity (ITN-12)' })
  @ApiOkResponse({ schema: { example: { message: 'Image removed successfully' } } })
  @ApiBadRequestResponse({ description: 'Invalid media identifier.' })
  remove(@Param('id') id: string, @Param('imageId') imageId: string, @Req() request: AuthenticatedRequest) {
    return this.media.removeForEntity(imageId, MediaEntityType.ItineraryActivity, id, request.authUser.id);
  }
}
