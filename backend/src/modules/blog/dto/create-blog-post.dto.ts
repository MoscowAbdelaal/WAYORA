import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BlogPostStatus } from '../schemas/blog-post.schema';

export class CreateBlogPostDto {
  @ApiProperty({
    description: 'Post title',
    maxLength: 160,
    example: 'A week exploring Cairo',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title!: string;

  @ApiProperty({
    description: 'Post body',
    example: 'We started our trip at...',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  body!: string;

  @ApiPropertyOptional({
    type: [String],
    maxItems: 5,
    example: ['cairo', 'travel'],
  })
  @IsOptional()
  @Transform(({ value }) => normalizeTags(parseJsonArray(value)))
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(30, { each: true })
  tags?: string[];

  @ApiPropertyOptional({ enum: BlogPostStatus, default: BlogPostStatus.Draft })
  @IsOptional()
  @IsEnum(BlogPostStatus)
  status?: BlogPostStatus;

  @ApiPropertyOptional({
    description: 'Optional owned itinerary ID to attach to the post (BLG-13).',
    example: '65f1a2b3c4d5e6f7a8b9c0d1',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  itineraryId?: string;
}

function normalizeTags(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((tag) =>
    typeof tag === 'string' ? tag.trim().toLocaleLowerCase('en') : tag,
  );
}

function parseJsonArray(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}
