import { ApiProperty } from '@nestjs/swagger';
import { BlogPostResponseDto } from './blog-post-response.dto';
import { BlogCommentResponseDto } from './blog-comment-response.dto';

export class BlogPostDetailResponseDto extends BlogPostResponseDto {
  @ApiProperty({
    type: [BlogCommentResponseDto],
    description: 'Comments ordered oldest first.',
  })
  comments!: BlogCommentResponseDto[];
}
