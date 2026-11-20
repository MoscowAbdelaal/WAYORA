import { Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  AdminAuditAction,
  AdminAuditLog,
  AdminAuditTargetType,
} from './schemas/admin-audit-log.schema';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs-query.dto';
import { DEFAULT_PAGE_SIZE } from '../../common/pagination/pagination';

@Injectable()
export class AdminAuditLogService {
  constructor(@Optional() @InjectModel(AdminAuditLog.name) private readonly logs?: Model<AdminAuditLog>) {}

  async record(actorId: string, action: AdminAuditAction, targetType: AdminAuditTargetType, targetId: string) {
    if (!this.logs) {
      throw new ServiceUnavailableException('Administrative audit logging is unavailable because the database is not configured');
    }
    const record = await this.logs.create({ actorId, action, targetType, targetId });
    return { id: record._id.toString(), occurredAt: record.get('occurredAt') };
  }

  async list(query: ListAuditLogsQueryDto) {
    if (!this.logs) {
      throw new ServiceUnavailableException('Administrative audit logging is unavailable because the database is not configured');
    }
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const filter: Record<string, unknown> = {};
    if (query.action) filter.action = query.action;
    if (query.targetType) filter.targetType = query.targetType;

    const [records, total] = await Promise.all([
      this.logs.find(filter)
        .select('actorId action targetType targetId occurredAt')
        .sort({ occurredAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.logs.countDocuments(filter),
    ]);
    const totalPages = Math.ceil(total / limit);
    return {
      auditLogs: records.map((record) => ({
        id: record._id.toString(),
        actorId: record.actorId,
        action: record.action,
        targetType: record.targetType,
        targetId: record.targetId,
        occurredAt: record.occurredAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && totalPages > 0,
      },
    };
  }
}
