import { ApiProperty } from '@nestjs/swagger';

export class BlogPostLikeResponseDto {
  @ApiProperty({ description: 'Whether the authenticated user currently likes the post.' })
  liked!: boolean;

  @ApiProperty({ description: 'Current number of likes on the post.', minimum: 0 })
  likeCount!: number;
}
