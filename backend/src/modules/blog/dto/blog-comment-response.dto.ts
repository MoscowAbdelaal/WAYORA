import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class BlogCommentResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() postId!: string;
  @ApiProperty() authorId!: string;
  @ApiProperty({ maxLength: 500 }) content!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) updatedAt?: Date;
}
