import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BlogPostStatus } from '../schemas/blog-post.schema';

export class BlogPostImageResponseDto {
  @ApiProperty({ example: '67295d9c4b1e8a0012345678' })
  id!: string;

  @ApiProperty({
    example: 'http://localhost:4000/api/media/files/550e8400-e29b-41d4-a716-446655440000.jpg',
  })
  url!: string;

  @ApiPropertyOptional({ example: 'image/jpeg' })
  mimeType?: string;

  @ApiPropertyOptional({ example: 102400 })
  size?: number;
}

export class BlogPostAuthorSummaryDto {
  @ApiProperty({ example: '67295d9c4b1e8a0012345678' })
  id!: string;

  @ApiProperty({ example: 'Ritaj Mohamed' })
  name!: string;
}

export class BlogPostResponseDto {
  @ApiProperty({ example: '67295d9c4b1e8a0012345679' })
  id!: string;

  @ApiProperty({ type: BlogPostAuthorSummaryDto })
  author!: BlogPostAuthorSummaryDto;

  @ApiProperty({ example: '5 Hidden Gems in Cairo for First-Time Travelers' })
  title!: string;

  @ApiProperty({ example: 'Exploring historic Cairo starts early in the morning...' })
  body!: string;

  @ApiProperty({ enum: BlogPostStatus, example: BlogPostStatus.Published })
  status!: BlogPostStatus;

  @ApiProperty({ type: [String], example: ['cairo', 'egypt'] })
  tags!: string[];

  @ApiProperty({ type: [BlogPostImageResponseDto] })
  images!: BlogPostImageResponseDto[];

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  publishedAt!: string | null;

  @ApiProperty({ example: 0 })
  likesCount!: number;

  @ApiProperty({ example: 0 })
  commentsCount!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;
}

export class PaginationMetaDto {
  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;

  @ApiProperty({ example: false })
  hasNextPage!: boolean;

  @ApiProperty({ example: false })
  hasPreviousPage!: boolean;
}

export class PaginatedBlogPostsResponseDto {
  @ApiProperty({ type: [BlogPostResponseDto] })
  posts!: BlogPostResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  pagination!: PaginationMetaDto;
}
