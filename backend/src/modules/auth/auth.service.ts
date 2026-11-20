import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes } from 'node:crypto';
import { Model } from 'mongoose';
import { EmailService } from '../email/email.service';
import { RegisterDto } from './dto/register.dto';
import { hashPassword } from './password-hasher';
import { AuthSession } from './schemas/auth-session.schema';
import { User } from './schemas/user.schema';

const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const GENERIC_RESET_MESSAGE =
  'If an account exists for that email address, a password-reset link will be sent.';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  constructor(
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional() private readonly emailService?: EmailService,
    @Optional() @InjectModel(AuthSession.name) private readonly sessions?: Model<AuthSession>,
  ) {}

  async register(input: RegisterDto) {
    const users = this.requireUsers();
    const email = input.email.trim().toLowerCase();
    if (await users.exists({ email })) {
      throw this.duplicateEmailException();
    }

    const passwordHash = await hashPassword(input.password);

    try {
      const user = await users.create({
        name: input.name.trim(),
        email,
        passwordHash,
        termsAndPrivacyConsent: input.termsAndPrivacyConsent,
        emailVerified: false,
      });

      if (this.emailService) {
        try {
          await this.issueVerificationEmail(
            user._id.toString(),
            email,
            user.name,
          );
        } catch {
          this.logger.warn(
            'Account registered, but verification email preparation failed',
          );
        }
      }

      return {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: false,
        termsAndPrivacyConsent: user.termsAndPrivacyConsent,
        createdAt: user.get('createdAt'),
      };
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 11000
      ) {
        throw this.duplicateEmailException();
      }
      throw error;
    }
  }

  async verifyEmail(token: string): Promise<{ message: string }> {
    const users = this.requireUsers();
    const now = new Date();
    const result = await users.updateOne(
      {
        emailVerificationTokenHash: hashToken(token),
        emailVerificationExpiresAt: { $gt: now },
        emailVerified: false,
      },
      {
        $set: { emailVerified: true },
        $unset: {
          emailVerificationTokenHash: 1,
          emailVerificationExpiresAt: 1,
        },
      },
    );

    if (result.modifiedCount !== 1) {
      throw new BadRequestException('Verification link is invalid, expired, or already used');
    }
    return { message: 'Email address verified successfully' };
  }

  async resendVerificationEmail(emailInput: string): Promise<{ message: string }> {
    const users = this.requireUsers();
    const email = emailInput.trim().toLowerCase();
    const user = await users.findOne({ email });
    if (user && !user.emailVerified) {
      await this.issueVerificationEmail(user._id.toString(), user.email, user.name);
    }
    // Same response for known, unknown, and already-verified addresses.
    return { message: 'If the account requires verification, a verification link will be sent.' };
  }

  async requestPasswordReset(emailInput: string): Promise<{ message: string }> {
    const users = this.requireUsers();
    const email = emailInput.trim().toLowerCase();
    const user = await users.findOne({ email });

    if (user) {
      const token = randomBytes(32).toString('hex');
      const tokenHash = hashToken(token);
      const expiresAt = new Date(Date.now() + PASSWORD_RESET_TOKEN_TTL_MS);

      await users.updateOne(
        { _id: user._id },
        {
          $set: {
            passwordResetTokenHash: tokenHash,
            passwordResetExpiresAt: expiresAt,
          },
        },
      );

      // The email service catches delivery failures; the public response remains generic.
      await this.emailService?.sendPasswordResetEmail(user.email, user.name, token);
    }

    return { message: GENERIC_RESET_MESSAGE };
  }

  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    const users = this.requireUsers();
    const now = new Date();
    const tokenHash = hashToken(token);
    const user = await users.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: now },
    });
    if (!user) {
      throw new BadRequestException('Password-reset link is invalid, expired, or already used');
    }

    const passwordHash = await hashPassword(newPassword);
    const result = await users.updateOne(
      {
        _id: user._id,
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { $gt: now },
      },
      {
        $set: { passwordHash, mustChangePassword: false },
        $unset: {
          passwordResetTokenHash: 1,
          passwordResetExpiresAt: 1,
        },
      },
    );

    // The token predicate makes the update single-use, including concurrent submissions.
    if (result.modifiedCount !== 1) {
      throw new BadRequestException('Password-reset link is invalid, expired, or already used');
    }

    // Revoke every active session so the new password takes effect immediately.
    if (this.sessions) {
      await this.sessions.updateMany(
        { userId: user._id, revokedAt: null },
        { $set: { revokedAt: now } },
      );
    }

    return { message: 'Password reset successfully. Please log in again.' };
  }

  private async issueVerificationEmail(userId: string, email: string, name: string): Promise<void> {
    const users = this.requireUsers();
    const token = randomBytes(32).toString('hex');
    await users.updateOne(
      { _id: userId },
      {
        $set: {
          emailVerified: false,
          emailVerificationTokenHash: hashToken(token),
          emailVerificationExpiresAt: new Date(Date.now() + VERIFICATION_TOKEN_TTL_MS),
        },
      },
    );
    await this.emailService?.sendVerificationEmail(email, name, token);
  }

  private requireUsers(): Model<User> {
    if (!this.users) {
      throw new ServiceUnavailableException(
        'Authentication is unavailable because the database is not configured',
      );
    }
    return this.users;
  }

  private duplicateEmailException() {
    return new ConflictException({
      message: 'Email is already registered',
      errors: [{ field: 'email', messages: ['email must be unique'] }],
    });
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
