import {
  BadRequestException,
  ConflictException,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes } from 'node:crypto';
import { Model } from 'mongoose';
import { RegisterDto } from './dto/register.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { hashPassword } from './password-hasher';
import { User, UserRole } from './schemas/user.schema';
import { AuthSession } from './schemas/auth-session.schema';
import { EmailDeliveryService } from '../notifications/email-delivery.service';

const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional() @InjectModel(AuthSession.name) private readonly sessions?: Model<AuthSession>,
    @Optional() private readonly emailDelivery?: EmailDeliveryService,
  ) {}

  async register(input: RegisterDto) {
    if (!this.users) {
      throw new ServiceUnavailableException(
        'Registration is unavailable because the database is not configured',
      );
    }

    const email = input.email.trim().toLowerCase();
    if (await this.users.exists({ email })) {
      throw this.duplicateEmailException();
    }

    const passwordHash = await hashPassword(input.password);

    const verificationToken = randomBytes(32).toString('base64url');
    try {
      const user = await this.users.create({
        name: input.name.trim(),
        email,
        passwordHash,
        role: UserRole.RegisteredUser,
        emailVerified: false,
        emailVerificationTokenHash: hashToken(verificationToken),
        emailVerificationExpiresAt: new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS),
        termsAndPrivacyConsent: input.termsAndPrivacyConsent,
      });

      await this.emailDelivery?.sendEmailVerification(
        user.email,
        user.name,
        `${process.env.FRONTEND_URL || 'http://localhost:3000'}/verify-email?token=${encodeURIComponent(verificationToken)}`,
      );

      return {
        id: user.id,
        name: user.name,
        email: user.email,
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

  async requestPasswordReset(input: ForgotPasswordDto): Promise<{ message: string }> {
    const message = 'If an account exists for that email, a password reset link has been sent';
    if (!this.users) return { message };
    const user = await this.users.findOne({ email: input.email.trim().toLowerCase() }).select('name email status');
    if (!user || user.status === 'Deactivated') return { message };
    const token = randomBytes(32).toString('base64url');
    await this.users.updateOne(
      { _id: user._id },
      { $set: { passwordResetTokenHash: hashToken(token), passwordResetExpiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS) } },
    );
    await this.emailDelivery?.sendPasswordReset(
      user.email,
      user.name,
      `${process.env.FRONTEND_URL || 'http://localhost:3000'}/reset-password?token=${encodeURIComponent(token)}`,
    );
    return { message };
  }

  async resetPassword(input: ResetPasswordDto): Promise<{ message: string }> {
    if (!this.users) throw new BadRequestException('Invalid or expired password reset link');
    const digest = hashToken(input.token);
    const user = await this.users.findOne({ passwordResetTokenHash: digest, passwordResetExpiresAt: { $gt: new Date() } }).select('+passwordResetTokenHash +passwordResetExpiresAt');
    if (!user) throw new BadRequestException('Invalid or expired password reset link');
    const passwordHash = await hashPassword(input.newPassword);
    const result = await this.users.updateOne(
      { _id: user._id, passwordResetTokenHash: digest, passwordResetExpiresAt: { $gt: new Date() } },
      { $set: { passwordHash, mustChangePassword: false }, $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 } },
    );
    if (result.modifiedCount !== 1) throw new BadRequestException('Invalid or expired password reset link');
    await this.sessions?.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    return { message: 'Password reset successfully. Please log in again.' };
  }

  async verifyEmail(token: string): Promise<{ message: string }> {
    if (!token || token.length < 20 || !this.users) {
      throw new BadRequestException('Invalid or expired verification link');
    }
    const result = await this.users.updateOne(
      {
        emailVerificationTokenHash: hashToken(token),
        emailVerificationExpiresAt: { $gt: new Date() },
        emailVerified: false,
      },
      {
        $set: { emailVerified: true },
        $unset: { emailVerificationTokenHash: 1, emailVerificationExpiresAt: 1 },
      },
    );
    if (result.modifiedCount !== 1) throw new BadRequestException('Invalid or expired verification link');
    return { message: 'Email address verified successfully' };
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
