import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsMongoId, IsOptional, IsString, Length } from 'class-validator';
import { MODERATABLE_CONTENT_TYPES } from '../../admin/dto/moderate-content.dto';
import type { ModeratableContentType } from '../../admin/dto/moderate-content.dto';

export class CreateContentReportDto {
  @ApiPropertyOptional({
    enum: MODERATABLE_CONTENT_TYPES,
    description: 'Type of content being reported (post, comment, review, itinerary)',
    example: 'post',
  })
  @IsOptional()
  @IsIn(MODERATABLE_CONTENT_TYPES)
  contentType?: ModeratableContentType;

  @ApiPropertyOptional({
    enum: MODERATABLE_CONTENT_TYPES,
    description: 'Alias for contentType',
    example: 'post',
  })
  @IsOptional()
  @IsIn(MODERATABLE_CONTENT_TYPES)
  type?: ModeratableContentType;

  @ApiPropertyOptional({
    description: '24-character hexadecimal ObjectId of the content item',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsMongoId()
  contentId?: string;

  @ApiPropertyOptional({
    description: 'Alias for contentId',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsMongoId()
  id?: string;

  @ApiProperty({
    description: 'Detailed reason explaining why this content is being reported (1-1000 characters)',
    minLength: 1,
    maxLength: 1000,
    example: 'Inappropriate content violating community guidelines.',
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Length(1, 1000)
  reason!: string;
}

export class ReportContentParamDto {
  @ApiProperty({
    enum: MODERATABLE_CONTENT_TYPES,
    description: 'Type of content being reported',
    example: 'post',
  })
  @IsIn(MODERATABLE_CONTENT_TYPES)
  type!: ModeratableContentType;

  @ApiProperty({
    description: '24-character hexadecimal ObjectId of the content item',
    example: '507f1f77bcf86cd799439011',
  })
  @IsMongoId()
  id!: string;
}

export class CreateReportReasonDto {
  @ApiProperty({
    description: 'Detailed reason explaining why this content is being reported (1-1000 characters)',
    minLength: 1,
    maxLength: 1000,
    example: 'Inappropriate content violating community guidelines.',
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Length(1, 1000)
  reason!: string;
}
