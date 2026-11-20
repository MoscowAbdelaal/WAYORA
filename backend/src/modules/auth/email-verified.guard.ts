import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import type { AuthenticatedRequest } from './access-token.guard';
import { User } from './schemas/user.schema';

@Injectable()
export class EmailVerifiedGuard implements CanActivate {
  constructor(
    @Optional()
    @InjectModel(User.name)
    private readonly users?: Model<User>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request =
      context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!this.users) {
      throw new ServiceUnavailableException(
        'Email verification is unavailable; booking cannot proceed',
      );
    }

    const user = await this.users
      .findById(request.authUser.id)
      .select('emailVerified');

    if (!user) {
      throw new ForbiddenException('Account is unavailable');
    }

    if (!user.emailVerified) {
      throw new ForbiddenException(
        'Verify your email address before completing a booking',
      );
    }

    return true;
  }
}