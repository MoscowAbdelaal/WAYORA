import { ApiProperty } from '@nestjs/swagger';
import { BlogPostStatus } from '../schemas/blog-post.schema';

export class BlogPostResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() body!: string;
  @ApiProperty({ type: [String] }) tags!: string[];
  @ApiProperty({ enum: BlogPostStatus }) status!: BlogPostStatus;
  @ApiProperty() authorId!: string;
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
}
