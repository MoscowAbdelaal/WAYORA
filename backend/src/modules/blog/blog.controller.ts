import {
  Body,
  Controller,
  Get,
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
  ApiPayloadTooLargeResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { MediaFilesInterceptor } from '../media/media-files.interceptor';
import type { UploadedMediaFile } from '../media/media.constants';
import { BlogPostResponseDto } from './dto/blog-post-response.dto';
import { CreateBlogPostDto } from './dto/create-blog-post.dto';
import { BlogService } from './blog.service';

@ApiTags('Blog posts')
@Controller('posts')
export class BlogController {
  constructor(private readonly blog: BlogService) {}

  @Post()
  @Authorize(UserRole.RegisteredUser)
  @UseInterceptors(new MediaFilesInterceptor())
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Create a travel blog post (BLG-01)',
    description:
      'Creates a draft by default. Published posts become visible through the public published-post query. Optional JPG/PNG images use the shared GEN-08 media service.',
  })
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['title', 'body'],
      properties: {
        title: { type: 'string', maxLength: 160 },
        body: { type: 'string' },
        tags: {
          oneOf: [
            { type: 'array', maxItems: 5, items: { type: 'string' } },
            { type: 'string', example: '["cairo","travel"]' },
          ],
          description:
            'JSON requests send an array; multipart requests send a JSON array string.',
        },
        status: { type: 'string', enum: ['Draft', 'Published'] },
        files: {
          type: 'array',
          maxItems: 5,
          items: { type: 'string', format: 'binary' },
          description: 'Optional JPG/PNG images, at most 5 MB each.',
        },
      },
    },
  })
  @ApiCreatedResponse({ type: BlogPostResponseDto })
  @ApiBadRequestResponse({
    description:
      'Title/body missing or blank, tags invalid, or unsupported status.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only registered users may create posts.',
  })
  @ApiPayloadTooLargeResponse({
    description: 'An image exceeds the shared 5 MB limit.',
  })
  @ApiServiceUnavailableResponse({
    description: 'The database or shared media service is unavailable.',
  })
  create(
    @Body() input: CreateBlogPostDto,
    @UploadedFiles() files: UploadedMediaFile[] | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.blog.create(request.authUser, input, files);
  }

  @Get()
  @ApiOperation({
    summary: 'List published blog posts (BLG-02)',
    description: 'Draft posts are excluded. Supports published posts only.',
  })
  @ApiOkResponse({ type: BlogPostResponseDto, isArray: true })
  @ApiServiceUnavailableResponse({
    description: 'The database is not configured.',
  })
  findPublished() {
    return this.blog.findPublished();
  }
}
