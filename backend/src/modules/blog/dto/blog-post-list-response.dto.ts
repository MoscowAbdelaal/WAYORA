import { ApiProperty } from '@nestjs/swagger';
import { BlogPostStatus } from '../schemas/blog-post.schema';
import { BlogPostResponseDto } from './blog-post-response.dto';

export class BlogPostSummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ enum: BlogPostStatus }) status!: BlogPostStatus;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ minimum: 0 }) likeCount!: number;
  @ApiProperty({ minimum: 0 }) commentCount!: number;
}

export class BlogPostListResponseDto {
  @ApiProperty({ type: [BlogPostSummaryDto] }) items!: BlogPostSummaryDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() totalPages!: number;
}

export class PublishedBlogPostPageResponseDto {
  @ApiProperty({ type: [BlogPostResponseDto] }) items!: BlogPostResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() totalPages!: number;
}
