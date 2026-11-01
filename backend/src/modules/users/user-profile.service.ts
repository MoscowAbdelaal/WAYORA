import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { HydratedDocument, Model } from 'mongoose';
import { User } from '../auth/schemas/user.schema';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class UserProfileService {
  constructor(@Optional() @InjectModel(User.name) private readonly users?: Model<User>) {}

  async getCurrentProfile(userId: string) {
    const users = this.requireUsers();
    const user = await users
      .findById(userId)
      .select('name email phoneNumber preferredCurrency role');
    if (!user) throw new NotFoundException('User profile not found');
    return toPublicProfile(user);
  }

  async updateCurrentProfile(userId: string, input: UpdateProfileDto) {
    const updates: Partial<Pick<User, 'name' | 'phoneNumber' | 'preferredCurrency'>> = {};
    if (input.name !== undefined) updates.name = input.name.trim();
    if (input.phoneNumber !== undefined) updates.phoneNumber = input.phoneNumber.trim();
    if (input.preferredCurrency !== undefined) updates.preferredCurrency = input.preferredCurrency;

    if (Object.keys(updates).length === 0) {
      throw new BadRequestException({
        message: ['At least one profile field must be provided'],
        errors: [{ field: 'body', messages: ['At least one profile field must be provided'] }],
      });
    }

    const user = await this.requireUsers()
      .findByIdAndUpdate(userId, { $set: updates }, { new: true, runValidators: true })
      .select('name email phoneNumber preferredCurrency role');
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
}

function toPublicProfile(user: HydratedDocument<User>) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phoneNumber: user.phoneNumber ?? null,
    preferredCurrency: user.preferredCurrency ?? 'USD',
    role: user.role,
  };
}
