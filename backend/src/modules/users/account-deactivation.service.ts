import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Inject,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AuthSession } from '../auth/schemas/auth-session.schema';
import { AccountStatus, User, UserRole } from '../auth/schemas/user.schema';
import { DeactivateAccountDto } from './dto/deactivate-account.dto';
import {
  UPCOMING_CONFIRMED_BOOKING_CHECKER,
} from './deactivation-integration';
import type { UpcomingConfirmedBookingChecker } from './deactivation-integration';

@Injectable()
export class AccountDeactivationService {
  constructor(
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional() @InjectModel(AuthSession.name) private readonly sessions?: Model<AuthSession>,
    @Optional()
    @Inject(UPCOMING_CONFIRMED_BOOKING_CHECKER)
    private readonly bookingChecker?: UpcomingConfirmedBookingChecker,
  ) {}

  async deactivate(userId: string, input: DeactivateAccountDto): Promise<{ message: string }> {
    const { users, sessions, bookingChecker } = this.requireIntegrations();
    if (input.confirmDeactivation !== true) {
      throw new ConflictException('Account deactivation requires explicit confirmation');
    }

    const user = await users.findById(userId).select('role status');
    if (!user) throw new NotFoundException('Account not found');
    if (user.role !== UserRole.RegisteredUser) {
      throw new ForbiddenException('Only registered users may deactivate their own account');
    }
    if ((user.status ?? AccountStatus.Active) !== AccountStatus.Active) {
      throw new ConflictException('Only active accounts can be deactivated');
    }

    if (await bookingChecker.hasUpcomingConfirmedBooking(userId, new Date())) {
      throw new ConflictException(
        'Account cannot be deactivated while upcoming confirmed flight or hotel bookings exist',
      );
    }

    const result = await users.updateOne(
      {
        _id: user._id,
        role: UserRole.RegisteredUser,
        $or: [
          { status: AccountStatus.Active },
          { status: { $exists: false } },
        ],
      },
      { $set: { status: AccountStatus.Deactivated } },
    );
    if (result.modifiedCount !== 1) {
      throw new ConflictException('Account status changed; refresh your session and try again');
    }

    await sessions.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    return { message: 'Account deactivated successfully' };
  }

  private requireIntegrations() {
    if (!this.users || !this.sessions) {
      throw new ServiceUnavailableException(
        'Account deactivation is unavailable because the database is not configured',
      );
    }
    if (!this.bookingChecker) {
      throw new ServiceUnavailableException(
        'Account deactivation is not ready until flight and hotel booking integrations are configured',
      );
    }
    return {
      users: this.users,
      sessions: this.sessions,
      bookingChecker: this.bookingChecker,
    };
  }
}
