import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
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
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { UploadedMediaFile } from '../media/media.constants';
import { MediaFilesInterceptor } from '../media/media-files.interceptor';
import { BlogPostsService } from './blog-posts.service';
import {
  BlogPostResponseDto,
  PaginatedBlogPostsResponseDto,
} from './dto/blog-post-response.dto';
import { CreateBlogPostDto } from './dto/create-blog-post.dto';
import { QueryMyPostsDto, QueryPublishedPostsDto } from './dto/query-blog-posts.dto';

type MediaUploadRequest = AuthenticatedRequest & {
  uploadedMediaFiles?: UploadedMediaFile[];
};

@ApiTags('Blog & Community')
@Controller('posts')
export class BlogPostsController {
  constructor(private readonly blogPostsService: BlogPostsService) {}

  @Post()
  @Authorize(UserRole.RegisteredUser)
  @HttpCode(HttpStatus.CREATED)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Create a blog post as Draft or Published (BLG-01)',
    description:
      'Allows an authenticated Registered User to create a new blog post in Draft or Published state with required title and body, and optional tags (up to 5) and images (up to 5).',
  })
  @ApiCreatedResponse({
    description: 'Blog post created successfully',
    type: BlogPostResponseDto,
  })
  @ApiBadRequestResponse({ description: 'Invalid input or missing title/body' })
  @ApiUnauthorizedResponse({ description: 'Authentication required' })
  @ApiForbiddenResponse({ description: 'Restricted to Registered Users' })
  async createPost(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateBlogPostDto,
  ): Promise<BlogPostResponseDto> {
    return this.blogPostsService.createPost(req.authUser, dto);
  }

  @Patch(':id/publish')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Publish an existing draft blog post (BLG-01)',
    description:
      'Transitions a Draft blog post owned by the authenticated author to Published status and sets publishedAt.',
  })
  @ApiParam({ name: 'id', description: 'Blog post ID' })
  @ApiOkResponse({
    description: 'Blog post published successfully',
    type: BlogPostResponseDto,
  })
  @ApiUnauthorizedResponse({ description: 'Authentication required' })
  @ApiForbiddenResponse({ description: 'Only the post author can publish this post' })
  @ApiNotFoundResponse({ description: 'Blog post not found' })
  async publishPost(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
  ): Promise<BlogPostResponseDto> {
    return this.blogPostsService.publishPost(req.authUser, id);
  }

  @Get()
  @ApiOperation({
    summary: 'List published blog posts (BLG-01, BLG-02)',
    description:
      'Returns paginated Published blog posts only. Unpublished Draft posts and hidden posts are strictly excluded.',
  })
  @ApiOkResponse({
    description: 'Paginated list of published blog posts',
    type: PaginatedBlogPostsResponseDto,
  })
  async findPublishedPosts(
    @Query() query: QueryPublishedPostsDto,
  ): Promise<PaginatedBlogPostsResponseDto> {
    return this.blogPostsService.findPublishedPosts(query);
  }

  @Get('mine')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "List the authenticated author's drafts and published posts (BLG-01, BLG-03)",
    description:
      'Returns paginated blog posts belonging to the authenticated author, including both Draft and Published posts.',
  })
  @ApiOkResponse({
    description: "Paginated list of the author's blog posts",
    type: PaginatedBlogPostsResponseDto,
  })
  @ApiUnauthorizedResponse({ description: 'Authentication required' })
  @ApiForbiddenResponse({ description: 'Restricted to Registered Users' })
  async findMyPosts(
    @Req() req: AuthenticatedRequest,
    @Query() query: QueryMyPostsDto,
  ): Promise<PaginatedBlogPostsResponseDto> {
    return this.blogPostsService.findMyPosts(req.authUser, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get a published blog post by ID (BLG-01, BLG-02)',
    description:
      'Returns a Published blog post by ID. Unpublished Draft posts are not publicly visible and return 404.',
  })
  @ApiParam({ name: 'id', description: 'Blog post ID' })
  @ApiOkResponse({
    description: 'Published blog post details',
    type: BlogPostResponseDto,
  })
  @ApiNotFoundResponse({ description: 'Published blog post not found' })
  async findPublishedPostById(@Param('id') id: string): Promise<BlogPostResponseDto> {
    return this.blogPostsService.findPublishedPostById(id);
  }

  @Post(':id/images')
  @Authorize(UserRole.RegisteredUser)
  @UseInterceptors(MediaFilesInterceptor)
  @HttpCode(HttpStatus.CREATED)
  @ApiCookieAuth('accessCookie')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload and attach images to a blog post (BLG-01, BLG-10, GEN-08)',
    description:
      'Uploads up to 5 JPG/PNG images (max 5 MB each) via the shared MediaUploadService and associates them with the blog post owned by the authenticated author.',
  })
  @ApiParam({ name: 'id', description: 'Blog post ID' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['files'],
      properties: {
        files: {
          type: 'array',
          maxItems: 5,
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @ApiCreatedResponse({
    description: 'Images uploaded and attached to the blog post',
    type: BlogPostResponseDto,
  })
  @ApiBadRequestResponse({ description: 'Invalid image file or limit exceeded' })
  @ApiUnauthorizedResponse({ description: 'Authentication required' })
  @ApiForbiddenResponse({ description: 'Only the post author can attach images' })
  @ApiNotFoundResponse({ description: 'Blog post not found' })
  async attachImages(
    @Req() req: MediaUploadRequest,
    @Param('id') id: string,
  ): Promise<BlogPostResponseDto> {
    return this.blogPostsService.attachImagesToPost(
      req.authUser,
      id,
      req.uploadedMediaFiles ?? [],
    );
  }
}
