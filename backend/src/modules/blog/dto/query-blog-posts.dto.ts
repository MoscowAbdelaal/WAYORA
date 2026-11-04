import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { BlogPostStatus, MAX_BLOG_TAG_LENGTH } from '../schemas/blog-post.schema';

export class QueryPublishedPostsDto {
  @ApiPropertyOptional({
    example: 'cairo',
    description: 'Optional keyword search matching post title or body',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    example: 'egypt',
    description: 'Optional tag filter (normalized to lowercase)',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @MaxLength(MAX_BLOG_TAG_LENGTH)
  tag?: string;

  @ApiPropertyOptional({
    example: '67295d9c4b1e8a0012345678',
    description: 'Optional filter by author ID (for author blog listings)',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  authorId?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 10;
}

export class QueryMyPostsDto {
  @ApiPropertyOptional({
    enum: BlogPostStatus,
    description: 'Optional filter by Draft or Published status',
  })
  @IsOptional()
  @IsEnum(BlogPostStatus, {
    message: `Status must be one of: ${Object.values(BlogPostStatus).join(', ')}`,
  })
  status?: BlogPostStatus;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 10;
}
