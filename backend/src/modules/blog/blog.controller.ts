import {
  Body,
  Delete,
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  HttpCode,
  HttpStatus,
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
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiNotFoundResponse,
  ApiNoContentResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { MediaFilesInterceptor } from '../media/media-files.interceptor';
import type { UploadedMediaFile } from '../media/media.constants';
import { BlogPostResponseDto } from './dto/blog-post-response.dto';
import { BlogPostDetailResponseDto } from './dto/blog-post-detail-response.dto';
import { ListPublishedPostsQueryDto } from './dto/list-published-posts-query.dto';
import { CreateBlogPostDto } from './dto/create-blog-post.dto';
import { UpdateBlogPostDto } from './dto/update-blog-post.dto';
import { ListMyPostsQueryDto } from './dto/list-my-posts-query.dto';
import {
  BlogPostListResponseDto,
  PublishedBlogPostPageResponseDto,
} from './dto/blog-post-list-response.dto';
import { BlogService } from './blog.service';
import { CreateBlogCommentDto } from './dto/create-blog-comment.dto';
import { UpdateBlogCommentDto } from './dto/update-blog-comment.dto';
import { BlogCommentResponseDto } from './dto/blog-comment-response.dto';
import { BlogPostLikeResponseDto } from './dto/blog-post-like-response.dto';
import { AttachBlogItineraryDto } from './dto/attach-blog-itinerary.dto';
import {
  AuthorProfileQueryDto,
  AuthorProfileResponseDto,
} from './dto/author-profile.dto';

@ApiTags('Blog posts')
@Controller('posts')
export class BlogController {
  constructor(private readonly blog: BlogService) {}

  @Post()
  @Authorize(UserRole.RegisteredUser)
  @UseInterceptors(new MediaFilesInterceptor())
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Create a travel blog post (BLG-01, BLG-13)',
    description:
      'Creates a draft by default. Published posts become visible through the public published-post query. Optional JPG/PNG images use the shared GEN-08 media service, and an optional owned itinerary can be attached.',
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
        itineraryId: {
          type: 'string',
          description: 'Optional owned itinerary ID to attach (BLG-13).',
        },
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
    summary: 'List or search published blog posts (BLG-02, BLG-09)',
    description:
      'Public paginated results. A query with no matches returns 200 with items: [], total: 0 and totalPages: 0. Draft and soft-deleted posts are excluded; an optional tag filters exact case-insensitive matches, and an optional keyword (search/q) matches title, tags, and author name ranked by interaction score (likes + comments) descending with newer posts first on ties.',
  })
  @ApiOkResponse({ type: PublishedBlogPostPageResponseDto })
  @ApiBadRequestResponse({
    description:
      'page must be positive; limit must be between 1 and 100; tag must contain 1 to 30 characters; search/q must contain 1 to 100 characters.',
  })
  @ApiServiceUnavailableResponse({
    description: 'The database is not configured.',
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    example: 20,
    description: 'Maximum 100.',
  })
  @ApiQuery({
    name: 'tag',
    required: false,
    type: String,
    example: 'cairo',
    maxLength: 30,
  })
  @ApiQuery({
    name: 'search',
    required: false,
    type: String,
    example: 'cairo',
    maxLength: 100,
    description: 'Keyword matched case-insensitively against title, tags, and author name.',
  })
  @ApiQuery({
    name: 'q',
    required: false,
    type: String,
    example: 'cairo',
    maxLength: 100,
    description: 'Alias for search keyword.',
  })
  findPublished(@Query() query: ListPublishedPostsQueryDto) {
    return this.blog.findPublished(query);
  }

  @Get('search')
  @ApiOperation({
    summary: 'Search and rank published blog posts (BLG-09)',
    description:
      'Searches published, non-deleted posts by keyword across title, tags, and author name, ranked by interaction score (likes + comments) descending with newer posts first on ties. A query with no matches returns 200 with items: [], total: 0 and totalPages: 0.',
  })
  @ApiOkResponse({ type: PublishedBlogPostPageResponseDto })
  @ApiBadRequestResponse({
    description:
      'page must be positive; limit must be between 1 and 100; tag must contain 1 to 30 characters; search/q must contain 1 to 100 characters.',
  })
  @ApiServiceUnavailableResponse({
    description: 'The database is not configured.',
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    example: 20,
    description: 'Maximum 100.',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    type: String,
    example: 'cairo',
    maxLength: 100,
  })
  @ApiQuery({
    name: 'q',
    required: false,
    type: String,
    example: 'cairo',
    maxLength: 100,
  })
  @ApiQuery({
    name: 'tag',
    required: false,
    type: String,
    example: 'cairo',
    maxLength: 30,
  })
  searchPublished(@Query() query: ListPublishedPostsQueryDto) {
    return this.blog.searchPublished(query);
  }

  @Get('mine')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: "List the authenticated author's posts (BLG-03)" })
  @ApiOkResponse({ type: BlogPostListResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only registered users may list their posts.',
  })
  @ApiBadRequestResponse({
    description: 'page must be positive; limit must be between 1 and 100.',
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    example: 20,
    description: 'Maximum 100.',
  })
  listMine(
    @Query() query: ListMyPostsQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.blog.listMine(request.authUser, query);
  }

  @Get('mine/:id')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Get an owned post's full content for editing (BLG-04)",
    description:
      'Returns the authenticated author’s own published post or private draft, including body, tags, images, and status. Other authors’ posts and deleted posts are not disclosed.',
  })
  @ApiOkResponse({ type: BlogPostResponseDto })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only registered users may edit posts.' })
  @ApiNotFoundResponse({ description: 'Post not found or not owned by the authenticated user.' })
  @ApiServiceUnavailableResponse({ description: 'The database is not configured.' })
  findMineForEdit(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.blog.findMineForEdit(id, request.authUser);
  }

  @Post(':id/comments')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Add a comment to a published post (BLG-05)' })
  @ApiBody({ type: CreateBlogCommentDto })
  @ApiCreatedResponse({ type: BlogCommentResponseDto })
  @ApiBadRequestResponse({ description: 'Content must contain 1 to 500 characters.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only registered users may comment.' })
  @ApiNotFoundResponse({ description: 'Published post not found.' })
  createComment(
    @Param('id') id: string,
    @Body() input: CreateBlogCommentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.blog.createComment(id, request.authUser, input);
  }

  @Get(':id/comments')
  @ApiOperation({ summary: 'List comments on a published post (BLG-05)' })
  @ApiOkResponse({ type: BlogCommentResponseDto, isArray: true, description: 'Comments in chronological order; a published post with no comments returns an empty array.' })
  @ApiNotFoundResponse({ description: 'Published post not found.' })
  findComments(@Param('id') id: string) {
    return this.blog.findComments(id);
  }

  @Post(':id/like')
  @Authorize(UserRole.RegisteredUser)
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Like a published blog post (BLG-06)' })
  @ApiOkResponse({ type: BlogPostLikeResponseDto })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only registered users may like posts.' })
  @ApiNotFoundResponse({ description: 'Published post not found.' })
  @ApiServiceUnavailableResponse({ description: 'The database is not configured.' })
  likePost(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.blog.likePost(id, request.authUser);
  }

  @Delete(':id/like')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Remove the authenticated user’s like (BLG-06)' })
  @ApiOkResponse({ type: BlogPostLikeResponseDto })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only registered users may unlike posts.' })
  @ApiNotFoundResponse({ description: 'Published post not found.' })
  @ApiServiceUnavailableResponse({ description: 'The database is not configured.' })
  unlikePost(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.blog.unlikePost(id, request.authUser);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a published blog post by ID (BLG-02)' })
  @ApiOkResponse({ type: BlogPostDetailResponseDto })
  @ApiNotFoundResponse({ description: 'Published post not found.' })
  @ApiServiceUnavailableResponse({
    description: 'The database is not configured.',
  })
  findPublishedById(@Param('id') id: string) {
    return this.blog.findPublishedById(id);
  }

  @Patch(':id')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: "Edit an owned blog post's title, body, or tags (BLG-04, BLG-08)",
  })
  @ApiConsumes('application/json')
  @ApiBody({ type: UpdateBlogPostDto })
  @ApiOkResponse({ type: BlogPostResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only registered users may edit posts.',
  })
  @ApiNotFoundResponse({
    description: 'Post not found or not owned by the authenticated user.',
  })
  @ApiBadRequestResponse({
    description:
      'At least one field is required; provided values must be valid.',
  })
  update(
    @Param('id') id: string,
    @Body() input: UpdateBlogPostDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.blog.update(id, request.authUser, input);
  }

  @Delete(':id')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete an owned blog post (BLG-04)' })
  @ApiNoContentResponse({ description: 'Post soft-deleted.' })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only registered users may delete posts.',
  })
  @ApiNotFoundResponse({
    description: 'Post not found or not owned by the authenticated user.',
  })
  async delete(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    await this.blog.delete(id, request.authUser);
  }

  @Post(':id/images')
  @Authorize(UserRole.RegisteredUser)
  @UseInterceptors(new MediaFilesInterceptor())
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Attach images to an owned blog post (BLG-10, GEN-08)',
    description:
      'Uploads JPG/PNG images (up to 5 MB each) through the shared GEN-08 media service and attaches them to the post, enforcing a maximum of 5 total images per post.',
  })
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
          description: 'JPG/PNG images, at most 5 MB each and 5 total per post.',
        },
      },
    },
  })
  @ApiCreatedResponse({ type: BlogPostResponseDto })
  @ApiBadRequestResponse({
    description:
      'Files missing, unsupported format, or post would exceed 5 images.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only registered users may attach post images.',
  })
  @ApiNotFoundResponse({
    description: 'Post not found or not owned by the authenticated user.',
  })
  @ApiPayloadTooLargeResponse({
    description: 'An image exceeds the shared 5 MB limit.',
  })
  @ApiServiceUnavailableResponse({
    description: 'The database or shared media service is unavailable.',
  })
  attachImages(
    @Param('id') id: string,
    @UploadedFiles() files: UploadedMediaFile[] | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.blog.attachImages(id, request.authUser, files);
  }

  @Delete(':id/images/:imageId')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Remove an image from an owned blog post (BLG-10)',
  })
  @ApiOkResponse({ type: BlogPostResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only registered users may remove post images.',
  })
  @ApiNotFoundResponse({
    description:
      'Post or image not found, or post not owned by the authenticated user.',
  })
  @ApiServiceUnavailableResponse({
    description: 'The database or shared media service is unavailable.',
  })
  removeImage(
    @Param('id') id: string,
    @Param('imageId') imageId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.blog.removeImage(id, imageId, request.authUser);
  }

  @Patch(':id/itinerary')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Attach an owned itinerary to an owned blog post (BLG-13)',
    description:
      'Associates an owned itinerary with an owned blog post while preserving itinerary ownership and visibility rules.',
  })
  @ApiConsumes('application/json')
  @ApiBody({ type: AttachBlogItineraryDto })
  @ApiOkResponse({ type: BlogPostResponseDto })
  @ApiBadRequestResponse({
    description: 'itineraryId is missing, blank, or malformed.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description:
      'Only registered users may attach itineraries to blog posts.',
  })
  @ApiNotFoundResponse({
    description:
      'Post or itinerary not found, or not owned by the authenticated user.',
  })
  @ApiServiceUnavailableResponse({
    description: 'The database is not configured.',
  })
  attachItinerary(
    @Param('id') id: string,
    @Body() input: AttachBlogItineraryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.blog.attachItinerary(id, request.authUser, input);
  }
}

@ApiTags('Blog tags')
@Controller('tags')
export class BlogTagsController {
  constructor(private readonly blog: BlogService) {}

  @Get(':tag/posts')
  @ApiOperation({
    summary: 'List published blog posts with an exact tag (BLG-08)',
  })
  @ApiOkResponse({
    type: PublishedBlogPostPageResponseDto,
    description: 'Paginated published posts that match the tag.',
  })
  @ApiBadRequestResponse({
    description: 'Tag must contain 1 to 30 characters.',
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    example: 20,
    description: 'Maximum 100.',
  })
  findPublishedByTag(
    @Param('tag') tag: string,
    @Query() query: ListMyPostsQueryDto,
  ) {
    return this.blog.findPublishedByTag(tag, query);
  }
}

@ApiTags('Blog comments')
@Controller('comments')
export class BlogCommentsController {
  constructor(private readonly blog: BlogService) {}

  @Get(':id')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Read an owned blog comment, including a hidden comment (GEN-10)' })
  @ApiOkResponse({ type: BlogCommentResponseDto })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only registered users may read their comments.' })
  @ApiNotFoundResponse({ description: 'Comment not found or not owned by the authenticated user.' })
  findOwnedComment(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.blog.findOwnedComment(id, request.authUser);
  }

  @Patch(':id')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Edit an owned blog comment (BLG-07)' })
  @ApiConsumes('application/json')
  @ApiBody({ type: UpdateBlogCommentDto })
  @ApiOkResponse({ type: BlogCommentResponseDto })
  @ApiBadRequestResponse({
    description: 'Content must contain 1 to 500 characters.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only registered users may edit comments.',
  })
  @ApiNotFoundResponse({
    description: 'Comment not found or not owned by the authenticated user.',
  })
  @ApiServiceUnavailableResponse({
    description: 'The database is not configured.',
  })
  updateComment(
    @Param('id') id: string,
    @Body() input: UpdateBlogCommentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.blog.updateComment(id, request.authUser, input);
  }

  @Delete(':id')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an owned blog comment (BLG-07)' })
  @ApiNoContentResponse({ description: 'Comment deleted.' })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({
    description: 'Only registered users may delete comments.',
  })
  @ApiNotFoundResponse({
    description: 'Comment not found or not owned by the authenticated user.',
  })
  @ApiServiceUnavailableResponse({
    description: 'The database is not configured.',
  })
  async deleteComment(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    await this.blog.deleteComment(id, request.authUser);
  }
}

@ApiTags('Blog authors')
@Controller('authors')
export class BlogAuthorsController {
  constructor(private readonly blog: BlogService) {}

  @Get(':id')
  @ApiOperation({
    summary: 'View public blog author profile (BLG-12)',
    description:
      "Public endpoint returning an author's display name, join date, paginated published blog posts, and paginated Public itineraries. Excludes drafts, deleted/hidden posts, private/hidden itineraries, and private account fields.",
  })
  @ApiOkResponse({
    type: AuthorProfileResponseDto,
    description: 'Public author profile with paginated posts and public itineraries.',
  })
  @ApiBadRequestResponse({
    description: 'Invalid pagination query parameters.',
  })
  @ApiNotFoundResponse({
    description: 'Author not found, invalid author ID, or author account is deactivated.',
  })
  @ApiServiceUnavailableResponse({
    description: 'The database is not configured.',
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    example: 10,
    description: 'Default 10, maximum 100.',
  })
  @ApiQuery({ name: 'postsPage', required: false, type: Number, example: 1 })
  @ApiQuery({
    name: 'postsLimit',
    required: false,
    type: Number,
    example: 10,
    description: 'Default 10, maximum 100.',
  })
  @ApiQuery({
    name: 'itinerariesPage',
    required: false,
    type: Number,
    example: 1,
  })
  @ApiQuery({
    name: 'itinerariesLimit',
    required: false,
    type: Number,
    example: 10,
    description: 'Default 10, maximum 100.',
  })
  getAuthorProfile(
    @Param('id') id: string,
    @Query() query: AuthorProfileQueryDto,
  ): Promise<AuthorProfileResponseDto> {
    return this.blog.getAuthorProfile(id, query);
  }
}
