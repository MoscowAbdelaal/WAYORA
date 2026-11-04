import { Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  AdminAuditAction,
  AdminAuditLog,
  AdminAuditTargetType,
} from './schemas/admin-audit-log.schema';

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
}
