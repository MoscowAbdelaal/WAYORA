import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { CreateBlogPostDto } from './create-blog-post.dto';

export class UpdateBlogPostDto implements Partial<CreateBlogPostDto> {
  @ApiPropertyOptional({ description: 'Updated post title.', maxLength: 160 })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title?: string;

  @ApiPropertyOptional({ description: 'Updated post body.' })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  body?: string;

  @ApiPropertyOptional({ type: [String], maxItems: 5, maxLength: 30 })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => normalizeTags(parseJsonArray(value)))
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(30, { each: true })
  tags?: string[];

  @ApiPropertyOptional({
    description: 'Optional owned itinerary ID to attach to the post (BLG-13).',
    example: '65f1a2b3c4d5e6f7a8b9c0d1',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  itineraryId?: string;
}

function parseJsonArray(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function normalizeTags(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((tag) =>
    typeof tag === 'string' ? tag.trim().toLocaleLowerCase('en') : tag,
  );
}
