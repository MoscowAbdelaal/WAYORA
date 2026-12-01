import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export const REPORT_RESOLUTION_ACTIONS = ['dismiss', 'hide', 'delete'] as const;
export type ReportResolutionAction = (typeof REPORT_RESOLUTION_ACTIONS)[number];

export class ResolveContentReportDto {
  @ApiProperty({ enum: REPORT_RESOLUTION_ACTIONS })
  @IsIn(REPORT_RESOLUTION_ACTIONS)
  action!: ReportResolutionAction;
}
