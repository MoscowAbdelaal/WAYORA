import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../../common/pagination/pagination';
import { MODERATABLE_CONTENT_TYPES } from '../../admin/dto/moderate-content.dto';
import type { ModeratableContentType } from '../../admin/dto/moderate-content.dto';
import { ReportStatus } from '../schemas/content-report.schema';

export class ListReportsQueryDto {
  @ApiPropertyOptional({ description: 'Page number (1-based)', default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Items per page',
    default: DEFAULT_PAGE_SIZE,
    minimum: 1,
    maximum: MAX_PAGE_SIZE,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit?: number = DEFAULT_PAGE_SIZE;

  @ApiPropertyOptional({ enum: Object.values(ReportStatus), description: 'Filter by report status' })
  @IsOptional()
  @IsEnum(ReportStatus)
  status?: ReportStatus;

  @ApiPropertyOptional({ enum: MODERATABLE_CONTENT_TYPES, description: 'Filter by content type' })
  @IsOptional()
  @IsIn(MODERATABLE_CONTENT_TYPES)
  contentType?: ModeratableContentType;
}
