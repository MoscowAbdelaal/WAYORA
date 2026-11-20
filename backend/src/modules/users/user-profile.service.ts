import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { HydratedDocument, Model } from 'mongoose';
import { Country } from '../../common/reference/country.schema';
import { User } from '../auth/schemas/user.schema';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class UserProfileService {
  constructor(
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional() @InjectModel(Country.name) private readonly countries?: Model<Country>,
  ) {}

  async getCurrentProfile(userId: string) {
    const users = this.requireUsers();
    const user = await users
      .findById(userId)
      .select('name email phoneNumber preferredCurrency role emailVerified');
    if (!user) throw new NotFoundException('User profile not found');
    return toPublicProfile(user);
  }

  async updateCurrentProfile(userId: string, input: UpdateProfileDto) {
    const updates: Partial<Pick<User, 'name' | 'phoneNumber' | 'preferredCurrency'>> = {};
    if (input.name !== undefined) updates.name = input.name.trim();
    if (input.phoneNumber !== undefined) updates.phoneNumber = input.phoneNumber.trim();
    if (input.preferredCurrency !== undefined) {
      const currency = input.preferredCurrency.trim().toUpperCase();
      await this.validatePreferredCurrency(currency);
      updates.preferredCurrency = currency;
    }

    if (Object.keys(updates).length === 0) {
      throw new BadRequestException({
        message: ['At least one profile field must be provided'],
        errors: [{ field: 'body', messages: ['At least one profile field must be provided'] }],
      });
    }

    const user = await this.requireUsers()
      .findByIdAndUpdate(userId, { $set: updates }, { new: true, runValidators: true })
      .select('name email phoneNumber preferredCurrency role emailVerified');
    if (!user) throw new NotFoundException('User profile not found');
    return toPublicProfile(user);
  }

  private requireUsers(): Model<User> {
    if (!this.users) {
      throw new ServiceUnavailableException(
        'User profiles are unavailable because the database is not configured',
      );
    }
    return this.users;
  }

  private async validatePreferredCurrency(currency: string): Promise<void> {
    if (!this.countries) {
      throw new ServiceUnavailableException(
        'Currency preferences are unavailable because country reference data is not configured',
      );
    }

    let seededCurrencies: unknown[];
    try {
      seededCurrencies = await this.countries.distinct('currency', {
        currency: { $type: 'string', $ne: '' },
      });
    } catch {
      throw new ServiceUnavailableException(
        'Currency preferences are unavailable because country reference data could not be read',
      );
    }

    const supportedCurrencies = seededCurrencies
      .filter((value): value is string => typeof value === 'string')
      .map((value) => value.trim().toUpperCase())
      .filter(Boolean);
    if (supportedCurrencies.length === 0) {
      throw new ServiceUnavailableException(
        'Currency preferences are unavailable because country reference data has not been seeded',
      );
    }

    if (!supportedCurrencies.includes(currency)) {
      const message = 'preferredCurrency must match a currency code in the seeded Countries reference data';
      throw new BadRequestException({
        message: [message],
        errors: [{ field: 'preferredCurrency', messages: [message] }],
      });
    }
  }
}

function toPublicProfile(user: HydratedDocument<User>) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phoneNumber: user.phoneNumber ?? null,
    preferredCurrency: user.preferredCurrency ?? null,
    role: user.role,
    emailVerified: Boolean(user.emailVerified),
  };
}
