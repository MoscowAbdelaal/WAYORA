import {
  ConflictException,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { Model } from 'mongoose';
import { RegisterDto } from './dto/register.dto';
import { User } from './schemas/user.schema';

const scrypt = promisify(scryptCallback);

@Injectable()
export class AuthService {
  constructor(
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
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

    const salt = randomBytes(16).toString('hex');
    const derivedKey = (await scrypt(input.password, salt, 64)) as Buffer;
    const passwordHash = `scrypt$${salt}$${derivedKey.toString('hex')}`;

    try {
      const user = await this.users.create({
        name: input.name.trim(),
        email,
        passwordHash,
        termsAndPrivacyConsent: input.termsAndPrivacyConsent,
      });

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

  private duplicateEmailException() {
    return new ConflictException({
      message: 'Email is already registered',
      errors: [{ field: 'email', messages: ['email must be unique'] }],
    });
  }
}
