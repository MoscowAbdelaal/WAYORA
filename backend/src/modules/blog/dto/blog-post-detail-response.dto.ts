import { ApiProperty } from '@nestjs/swagger';
import { BlogPostResponseDto } from './blog-post-response.dto';

export class BlogPostDetailResponseDto extends BlogPostResponseDto {
  @ApiProperty({
    type: [Object],
    description:
      'Comments on the post. This is empty until BLG-05 is implemented.',
  })
  comments!: Array<Record<string, unknown>>;
}
