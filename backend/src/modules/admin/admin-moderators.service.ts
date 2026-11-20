import {
  BadRequestException,
  ConflictException,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { hashPassword } from '../auth/password-hasher';
import { AccountStatus, User, UserRole } from '../auth/schemas/user.schema';
import { Airline } from '../airlines/schemas/airline.schema';
import { CreateModeratorDto } from './dto/create-moderator.dto';
import { EmailService } from '../email/email.service';

@Injectable()
export class AdminModeratorsService {
  constructor(
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional() @InjectModel(Airline.name) private readonly airlines?: Model<Airline>,
    @Optional() @InjectConnection() private readonly connection?: Connection,
    @Optional() private readonly emailService?: EmailService,
  ) {}

  async createModerator(input: CreateModeratorDto) {
    const users = this.requireUsers();
    if (!Types.ObjectId.isValid(input.providerId)) {
      invalid('providerId', 'providerId must be a valid provider ID');
    }

    const providerId = new Types.ObjectId(input.providerId);
    await this.assertProviderExists(input.role, providerId);

    const passwordHash = await hashPassword(input.temporaryPassword);
    try {
      const moderator = await users.create({
        name: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        passwordHash,
        role: input.role,
        assignedProviderId: providerId,
        mustChangePassword: true,
        status: AccountStatus.Active,
        failedLoginAttempts: 0,
        lockUntil: null,
        termsAndPrivacyConsent: false,
      });

      // The temporary credential is delivered through the configured SMTP adapter.
      // The adapter never logs the password and routes mail to SMTP_TEST_INBOX in test mode.
      await this.emailService?.sendModeratorInvitation(
        moderator.email,
        moderator.name,
        moderator.role,
        input.temporaryPassword,
      );

      return {
        id: moderator._id.toString(),
        name: moderator.name,
        email: moderator.email,
        role: moderator.role,
        status: moderator.status,
        assignedProviderId: moderator.assignedProviderId?.toString(),
        mustChangePassword: moderator.mustChangePassword,
      };
    } catch (error) {
      if (isDuplicateKeyError(error)) throw emailConflict();
      throw error;
    }
  }

  private async assertProviderExists(
    role: UserRole.HotelModerator | UserRole.AirlineModerator,
    providerId: Types.ObjectId,
  ): Promise<void> {
    if (role === UserRole.AirlineModerator) {
      if (!this.airlines) {
        throw new ServiceUnavailableException(
          'Airline moderator creation is unavailable because airline profiles are not configured',
        );
      }
      if (!(await this.airlines.exists({ _id: providerId }))) {
        invalid('providerId', 'Selected airline does not exist');
      }
      return;
    }

    if (!this.connection) {
      throw new ServiceUnavailableException(
        'Hotel moderator creation is unavailable because hotel profiles are not configured',
      );
    }
    const hotel = await this.connection.collection('hotels').findOne(
      { _id: providerId },
      { projection: { _id: 1 } },
    );
    if (!hotel) invalid('providerId', 'Selected hotel does not exist');
  }

  private requireUsers(): Model<User> {
    if (!this.users) {
      throw new ServiceUnavailableException(
        'Moderator creation is unavailable because the database is not configured',
      );
    }
    return this.users;
  }
}

function invalid(field: string, message: string): never {
  throw new BadRequestException({
    message: [message],
    errors: [{ field, messages: [message] }],
  });
}

function emailConflict(): ConflictException {
  const message = 'An account with this email address already exists';
  return new ConflictException({
    message: [message],
    errors: [{ field: 'email', messages: [message] }],
  });
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}
