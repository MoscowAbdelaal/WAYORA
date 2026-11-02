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
import { hashPassword } from '../auth/password-hasher';
import { User, UserRole } from '../auth/schemas/user.schema';
import { AdminPasswordResetDto } from './dto/admin-password-reset.dto';

const RESETTABLE_ROLES = [
  UserRole.RegisteredUser,
  UserRole.HotelModerator,
  UserRole.AirlineModerator,
];

@Injectable()
export class AdminPasswordResetService {
  constructor(@Optional() @InjectModel(User.name) private readonly users?: Model<User>) {}

  async resetPassword(targetUserId: string, input: AdminPasswordResetDto) {
    const users = this.requireUsers();
    if (!Types.ObjectId.isValid(targetUserId)) {
      throw new BadRequestException({
        message: ['id must be a valid account ID'],
        errors: [{ field: 'id', messages: ['id must be a valid account ID'] }],
      });
    }

    const user = await users.findById(targetUserId).select('role');
    if (!user) throw new NotFoundException('Account not found');
    if (!RESETTABLE_ROLES.includes(user.role)) {
      throw new BadRequestException('Only registered users and moderators can be reset');
    }

    const passwordHash = await hashPassword(input.temporaryPassword);
    const result = await users.updateOne(
      { _id: user._id, role: user.role },
      {
        $set: {
          passwordHash,
          mustChangePassword: true,
          failedLoginAttempts: 0,
          lockUntil: null,
        },
      },
    );
    if (result.matchedCount === 0) {
      throw new ConflictException('Account changed while the password reset was being processed');
    }

    return {
      message: 'Temporary password set. The account holder must change it after logging in.',
    };
  }

  private requireUsers(): Model<User> {
    if (!this.users) {
      throw new ServiceUnavailableException(
        'Password reset is unavailable because the database is not configured',
      );
    }
    return this.users;
  }
}
