import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { AdminAuditAction, AdminAuditTargetType } from '../schemas/admin-audit-log.schema';
import { DEFAULT_PAGE_SIZE } from '../../../common/pagination/pagination';

export class ListAuditLogsQueryDto {
  @IsOptional()
  @IsEnum(AdminAuditAction)
  action?: AdminAuditAction;

  @IsOptional()
  @IsEnum(AdminAuditTargetType)
  targetType?: AdminAuditTargetType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = DEFAULT_PAGE_SIZE;
}
