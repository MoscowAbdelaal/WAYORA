import { Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User } from '../auth/schemas/user.schema';
import { ListAccountsQueryDto } from './dto/list-accounts-query.dto';

interface AccountListRecord {
  name: string;
  email: string;
  role: User['role'];
  status: User['status'];
  createdAt: Date;
}

@Injectable()
export class AdminAccountsService {
  constructor(@Optional() @InjectModel(User.name) private readonly users?: Model<User>) {}

  async listAccounts(query: ListAccountsQueryDto) {
    const users = this.requireUsers();
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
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

    const totalPages = Math.ceil(total / limit);
    return {
      accounts: records.map((account) => ({
        name: account.name,
        email: account.email,
        role: account.role,
        status: account.status,
        registrationDate: account.createdAt,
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

  private requireUsers(): Model<User> {
    if (!this.users) {
      throw new ServiceUnavailableException(
        'Account listing is unavailable because the database is not configured',
      );
    }
    return this.users;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
