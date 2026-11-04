import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  BlogPostStatus,
  MAX_BLOG_BODY_LENGTH,
  MAX_BLOG_POST_IMAGES,
  MAX_BLOG_POST_TAGS,
  MAX_BLOG_TAG_LENGTH,
  MAX_BLOG_TITLE_LENGTH,
} from '../schemas/blog-post.schema';

export class BlogPostImageInputDto {
  @ApiProperty({ example: '67295d9c4b1e8a0012345678', description: 'Uploaded media asset ID' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Image id must not be empty' })
  id!: string;

  @ApiProperty({
    example: 'http://localhost:4000/api/media/files/550e8400-e29b-41d4-a716-446655440000.jpg',
    description: 'Public URL returned by the shared media upload service',
  })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Image url must not be empty' })
  url!: string;

  @ApiPropertyOptional({ example: 'image/jpeg' })
  @IsOptional()
  @IsString()
  mimeType?: string;

  @ApiPropertyOptional({ example: 102400 })
  @IsOptional()
  @IsInt()
  @Min(1)
  size?: number;
}

export class CreateBlogPostDto {
  @ApiProperty({
    example: '5 Hidden Gems in Cairo for First-Time Travelers',
    description: 'Blog post title (required, 1-150 characters)',
    maxLength: MAX_BLOG_TITLE_LENGTH,
  })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Title must be a string' })
  @IsNotEmpty({ message: 'Title is required and must not be empty' })
  @MaxLength(MAX_BLOG_TITLE_LENGTH, {
    message: `Title must not exceed ${MAX_BLOG_TITLE_LENGTH} characters`,
  })
  title!: string;

  @ApiProperty({
    example: 'Exploring historic Cairo starts early in the morning at Khan el-Khalili...',
    description: 'Main content body of the blog post (required)',
    maxLength: MAX_BLOG_BODY_LENGTH,
  })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Body must be a string' })
  @IsNotEmpty({ message: 'Body is required and must not be empty' })
  @MaxLength(MAX_BLOG_BODY_LENGTH, {
    message: `Body must not exceed ${MAX_BLOG_BODY_LENGTH} characters`,
  })
  body!: string;

  @ApiPropertyOptional({
    enum: BlogPostStatus,
    default: BlogPostStatus.Draft,
    example: BlogPostStatus.Draft,
    description: 'Initial publication state of the blog post (Draft or Published)',
  })
  @IsOptional()
  @IsEnum(BlogPostStatus, {
    message: `Status must be one of: ${Object.values(BlogPostStatus).join(', ')}`,
  })
  status?: BlogPostStatus;

  @ApiPropertyOptional({
    type: [String],
    example: ['cairo', 'egypt', 'budget-travel'],
    description: `Optional searchable tags (maximum ${MAX_BLOG_POST_TAGS} tags)`,
    maxItems: MAX_BLOG_POST_TAGS,
  })
  @IsOptional()
  @IsArray({ message: 'Tags must be an array of strings' })
  @ArrayMaxSize(MAX_BLOG_POST_TAGS, {
    message: `A blog post can have at most ${MAX_BLOG_POST_TAGS} tags`,
  })
  @Transform(({ value }: { value: unknown }) => {
    if (!Array.isArray(value)) return value;
    const normalized = value
      .map((item) => (typeof item === 'string' ? item.trim().toLowerCase() : item))
      .filter((item) => item !== '');
    return Array.from(new Set(normalized));
  })
  @IsString({ each: true, message: 'Each tag must be a string' })
  @IsNotEmpty({ each: true, message: 'Tags must not contain empty strings' })
  @MaxLength(MAX_BLOG_TAG_LENGTH, {
    each: true,
    message: `Each tag must not exceed ${MAX_BLOG_TAG_LENGTH} characters`,
  })
  tags?: string[];

  @ApiPropertyOptional({
    type: [BlogPostImageInputDto],
    description: `Optional uploaded image references (maximum ${MAX_BLOG_POST_IMAGES} images)`,
    maxItems: MAX_BLOG_POST_IMAGES,
  })
  @IsOptional()
  @IsArray({ message: 'Images must be an array' })
  @ArrayMaxSize(MAX_BLOG_POST_IMAGES, {
    message: `A blog post can have at most ${MAX_BLOG_POST_IMAGES} images`,
  })
  @ValidateNested({ each: true })
  @Type(() => BlogPostImageInputDto)
  images?: BlogPostImageInputDto[];
}
