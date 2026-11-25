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
import { hashPassword } from './password-hasher';
import { User } from './schemas/user.schema';
import { EmailDeliveryService } from '../notifications/email-delivery.service';

const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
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
        emailVerified: false,
        emailVerificationTokenHash: hashVerificationToken(verificationToken),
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

  async verifyEmail(token: string): Promise<{ message: string }> {
    if (!token || token.length < 20 || !this.users) {
      throw new BadRequestException('Invalid or expired verification link');
    }
    const result = await this.users.updateOne(
      {
        emailVerificationTokenHash: hashVerificationToken(token),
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

function hashVerificationToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
