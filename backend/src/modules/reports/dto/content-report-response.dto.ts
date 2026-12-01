import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MODERATABLE_CONTENT_TYPES } from '../../admin/dto/moderate-content.dto';
import type { ModeratableContentType } from '../../admin/dto/moderate-content.dto';
import { ReportStatus } from '../schemas/content-report.schema';

export class ContentReportResponseDto {
  @ApiProperty({ description: 'Unique identifier of the content report', example: '507f1f77bcf86cd799439011' })
  id!: string;

  @ApiProperty({ description: 'User ID of the reporter', example: '507f1f77bcf86cd799439012' })
  reporterId!: string;

  @ApiProperty({ enum: MODERATABLE_CONTENT_TYPES, description: 'Type of reported content', example: 'post' })
  contentType!: ModeratableContentType;

  @ApiProperty({ description: 'ID of the reported content item', example: '507f1f77bcf86cd799439013' })
  contentId!: string;

  @ApiProperty({ description: 'Reason provided by the reporter', example: 'Spam and harassment' })
  reason!: string;

  @ApiProperty({ enum: Object.values(ReportStatus), description: 'Current moderation status of the report', example: 'Open' })
  status!: ReportStatus;

  @ApiProperty({ description: 'Date and time when the report was submitted' })
  createdAt!: Date;

  @ApiProperty({ description: 'Date and time when the report was last updated' })
  updatedAt!: Date;

  @ApiPropertyOptional({ description: 'Date and time when the report was resolved or dismissed', nullable: true })
  resolvedAt?: Date | null;

  @ApiPropertyOptional({ description: 'Admin ID who resolved or dismissed the report', nullable: true })
  resolvedBy?: string | null;

  @ApiPropertyOptional({ description: 'Resolution action applied (e.g. dismissed, hidden, deleted)', nullable: true })
  resolutionAction?: string | null;
}
