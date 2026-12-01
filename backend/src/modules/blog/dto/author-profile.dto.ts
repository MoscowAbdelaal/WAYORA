import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
} from '../../../common/pagination/pagination';
import { BlogPostResponseDto } from './blog-post-response.dto';

export class AuthorProfileQueryDto {
  @ApiPropertyOptional({
    description: 'Default 1-based page number applied when list-specific page params are omitted.',
    default: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({
    description: 'Default page size applied when list-specific limit params are omitted (max 100).',
    default: DEFAULT_PAGE_SIZE,
    minimum: 1,
    maximum: MAX_PAGE_SIZE,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit?: number;

  @ApiPropertyOptional({
    description: '1-based page number for published posts.',
    default: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  postsPage?: number;

  @ApiPropertyOptional({
    description: 'Items per page for published posts (default 10, max 100).',
    default: DEFAULT_PAGE_SIZE,
    minimum: 1,
    maximum: MAX_PAGE_SIZE,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  postsLimit?: number;

  @ApiPropertyOptional({
    description: '1-based page number for public itineraries.',
    default: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  itinerariesPage?: number;

  @ApiPropertyOptional({
    description: 'Items per page for public itineraries (default 10, max 100).',
    default: DEFAULT_PAGE_SIZE,
    minimum: 1,
    maximum: MAX_PAGE_SIZE,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  itinerariesLimit?: number;
}

export class AuthorPaginationMetadataDto {
  @ApiProperty({ example: 1 }) page!: number;
  @ApiProperty({ example: 10 }) limit!: number;
  @ApiProperty({ example: 12 }) total!: number;
  @ApiProperty({ example: 2 }) totalPages!: number;
  @ApiProperty({ example: true }) hasNextPage!: boolean;
  @ApiProperty({ example: false }) hasPreviousPage!: boolean;
}

export class PublicAuthorSummaryDto {
  @ApiProperty({ description: 'Public identifier of the author.' })
  id!: string;

  @ApiProperty({ description: 'Public display name of the author.' })
  name!: string;

  @ApiProperty({ description: 'Timestamp when the author joined WAYORA.' })
  joinedAt!: Date;
}

export class PublicAuthorItinerarySummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: [String] }) countries!: string[];
  @ApiProperty() startDate!: Date;
  @ApiProperty({ minimum: 0 }) numberOfDays!: number;
  @ApiProperty({ enum: ['Public'] }) visibility!: 'Public';
  @ApiPropertyOptional() createdAt?: Date;
  @ApiPropertyOptional() updatedAt?: Date;
}

export class AuthorProfilePostsPageDto {
  @ApiProperty({ type: [BlogPostResponseDto] }) items!: BlogPostResponseDto[];
  @ApiProperty({ type: AuthorPaginationMetadataDto })
  pagination!: AuthorPaginationMetadataDto;
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() totalPages!: number;
  @ApiProperty() hasNextPage!: boolean;
  @ApiProperty() hasPreviousPage!: boolean;
}

export class AuthorProfileItinerariesPageDto {
  @ApiProperty({ type: [PublicAuthorItinerarySummaryDto] })
  items!: PublicAuthorItinerarySummaryDto[];
  @ApiProperty({ type: AuthorPaginationMetadataDto })
  pagination!: AuthorPaginationMetadataDto;
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() totalPages!: number;
  @ApiProperty() hasNextPage!: boolean;
  @ApiProperty() hasPreviousPage!: boolean;
}

export class AuthorProfileResponseDto {
  @ApiProperty({ type: PublicAuthorSummaryDto })
  author!: PublicAuthorSummaryDto;

  @ApiProperty({ type: AuthorProfilePostsPageDto })
  posts!: AuthorProfilePostsPageDto;

  @ApiProperty({ type: AuthorProfileItinerariesPageDto })
  itineraries!: AuthorProfileItinerariesPageDto;
}
