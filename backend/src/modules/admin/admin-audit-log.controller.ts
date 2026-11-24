import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Authorize } from '../authorization/authorize.decorator';
import { UserRole } from '../auth/schemas/user.schema';
import { AdminAuditAction, AdminAuditTargetType } from './schemas/admin-audit-log.schema';
import { AdminAuditLogService } from './admin-audit-log.service';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs-query.dto';

@ApiTags('Admin Audit Logs')
@ApiCookieAuth('accessCookie')
@Controller('admin/audit-logs')
export class AdminAuditLogController {
  constructor(private readonly auditLogs: AdminAuditLogService) {}

  @Get()
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'Read the append-only administrative audit log (GEN-07)' })
  @ApiQuery({ name: 'action', required: false, enum: AdminAuditAction })
  @ApiQuery({ name: 'targetType', required: false, enum: AdminAuditTargetType })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20, description: 'Maximum 100.' })
  @ApiOkResponse({
    description: 'Read-only audit records; no matches return auditLogs: [] and zero pagination totals. Secrets and mutable resource snapshots are never stored.',
    schema: {
      example: {
        auditLogs: [{
          id: '6712f8a64ed426807929a789',
          actorId: '6712f8a64ed426807929a123',
          action: 'account_suspended',
          targetType: 'account',
          targetId: '6712f8a64ed426807929a456',
          occurredAt: '2026-11-05T10:00:00.000Z',
        }],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false },
      },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid action, target type, page, or limit.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only administrators may read audit logs.' })
  @ApiServiceUnavailableResponse({ description: 'Audit persistence is unavailable.' })
  list(@Query() query: ListAuditLogsQueryDto) {
    return this.auditLogs.list(query);
  }
}
