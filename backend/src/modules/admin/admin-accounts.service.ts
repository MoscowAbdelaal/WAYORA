import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { DEFAULT_PAGE_SIZE } from '../../common/pagination/pagination';
import { AccountStatus, User, UserRole } from '../auth/schemas/user.schema';
import { AuthSession } from '../auth/schemas/auth-session.schema';
import { NotificationCategory, NotificationType } from '../notifications/notification.constants';
import { NotificationService } from '../notifications/notification.service';
import { AdminAuditLogService } from './admin-audit-log.service';
import { AdminAuditAction, AdminAuditTargetType } from './schemas/admin-audit-log.schema';
import { ListAccountsQueryDto } from './dto/list-accounts-query.dto';
import { paginationMetadata } from '../../common/pagination/pagination';

interface AccountListRecord {
  name: string;
  email: string;
  role: User['role'];
  status: User['status'];
  createdAt: Date;
}

@Injectable()
export class AdminAccountsService {
  constructor(
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional() private readonly notifications?: NotificationService,
    @Optional() private readonly auditLog?: AdminAuditLogService,
    @Optional() @InjectModel(AuthSession.name) private readonly authSessions?: Model<AuthSession>,
  ) {}

  async listAccounts(query: ListAccountsQueryDto) {
    const users = this.requireUsers();
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const filter: Record<string, unknown> = {};

    if (query.role) filter.role = query.role;
    if (query.status) filter.status = query.status;

    const search = query.search?.trim();
    if (search) {
      const expression = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: expression }, { email: expression }];
    }

    const [records, total] = await Promise.all([
      users
        .find(filter)
        .select('name email role status createdAt')
        .sort({ createdAt: -1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<AccountListRecord[]>(),
      users.countDocuments(filter),
    ]);

    return {
      accounts: records.map((account) => ({
        name: account.name,
        email: account.email,
        role: account.role,
        status: account.status ?? AccountStatus.Active,
        registrationDate: account.createdAt,
      })),
      pagination: paginationMetadata(page, limit, total),
    };
  }

  async suspendAccount(accountId: string, actorId: string) {
    return this.changeAccountStatus(accountId, actorId, AccountStatus.Suspended);
  }

  async reactivateAccount(accountId: string, actorId: string) {
    return this.changeAccountStatus(accountId, actorId, AccountStatus.Active);
  }

  private async changeAccountStatus(accountId: string, actorId: string, nextStatus: AccountStatus) {
    const users = this.requireUsers();
    const auditLog = this.requireAuditLog();
    if (!Types.ObjectId.isValid(accountId)) {
      throw new BadRequestException({
        message: ['id must be a valid account ID'],
        errors: [{ field: 'id', messages: ['id must be a valid account ID'] }],
      });
    }

    const account = await users.findById(accountId).select('role status');
    if (!account) throw new NotFoundException('Account not found');
    if (![UserRole.RegisteredUser, UserRole.AirlineModerator, UserRole.HotelModerator].includes(account.role)) {
      throw new BadRequestException('Only registered users and moderators can be suspended or reactivated');
    }
    const currentStatus = account.status ?? AccountStatus.Active;
    const expectedStatus = nextStatus === AccountStatus.Suspended ? AccountStatus.Active : AccountStatus.Suspended;
    if (currentStatus !== expectedStatus) {
      throw new ConflictException(
        nextStatus === AccountStatus.Suspended
          ? 'Only active accounts can be suspended'
          : 'Only suspended accounts can be reactivated',
      );
    }

    const currentStatusFilter = currentStatus === AccountStatus.Active
      ? { $or: [{ status: AccountStatus.Active }, { status: { $exists: false } }] }
      : { status: currentStatus };
    const update = await users.updateOne(
      { _id: account._id, role: account.role, ...currentStatusFilter },
      { $set: { status: nextStatus } },
    );
    if (update.matchedCount === 0) {
      throw new ConflictException('Account status changed while the request was being processed');
    }

    if (nextStatus === AccountStatus.Suspended && this.authSessions) {
      await this.authSessions.updateMany(
        { userId: account._id, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
    }

    await auditLog.record(
      actorId,
      nextStatus === AccountStatus.Suspended ? AdminAuditAction.AccountSuspended : AdminAuditAction.AccountReactivated,
      AdminAuditTargetType.Account,
      accountId,
    );

    if (nextStatus === AccountStatus.Suspended) {
      await this.notifications?.createNotification(accountId, {
        type: NotificationType.AccountSuspension,
        category: NotificationCategory.Account,
        title: 'Account suspended',
        message: 'Your account has been suspended by an administrator.',
      });
    }

    return { id: accountId, status: nextStatus };
  }

  private requireUsers(): Model<User> {
    if (!this.users) {
      throw new ServiceUnavailableException(
        'Account listing is unavailable because the database is not configured',
      );
    }
    return this.users;
  }

  private requireAuditLog(): AdminAuditLogService {
    if (!this.auditLog) {
      throw new ServiceUnavailableException('Administrative audit logging is unavailable');
    }
    return this.auditLog;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
