import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BlogPostStatus } from '../schemas/blog-post.schema';

export class BlogPostResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() body!: string;
  @ApiPropertyOptional({
    description: 'Short text excerpt of the post body (up to 160 characters).',
  })
  excerpt?: string;
  @ApiProperty({ type: [String] }) tags!: string[];
  @ApiProperty({ enum: BlogPostStatus }) status!: BlogPostStatus;
  @ApiProperty() authorId!: string;
  @ApiPropertyOptional({ description: 'Display name of the post author.' })
  authorName?: string;
  @ApiProperty({ type: [Object] }) images!: Array<{
    assetId: string;
    url: string;
  }>;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
  @ApiProperty({ description: 'Denormalized total likes.', minimum: 0 })
  likeCount!: number;
  @ApiProperty({ description: 'Denormalized total comments.', minimum: 0 })
  commentCount!: number;
  @ApiPropertyOptional({
    description: 'Interaction score calculated as likeCount + commentCount.',
    minimum: 0,
  })
  interactionScore?: number;
}
