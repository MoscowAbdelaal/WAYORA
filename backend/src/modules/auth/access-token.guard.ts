import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { AuthSessionService, AuthenticatedUser } from './auth-session.service';
import { readAuthCookie } from './auth-cookie.util';
import { ALLOW_FORCED_PASSWORD_CHANGE } from './allow-forced-password-change.decorator';

export interface AuthenticatedRequest extends Request {
  authUser: AuthenticatedUser;
}

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(
    private readonly authSessions: AuthSessionService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = readAuthCookie(request, 'access_token');
    if (!token) throw new UnauthorizedException('Authentication required');
    const authUser = await this.authSessions.authenticateAccessToken(token);
    const allowsForcedPasswordChange = this.reflector.getAllAndOverride<boolean>(
      ALLOW_FORCED_PASSWORD_CHANGE,
      [context.getHandler(), context.getClass()],
    );
    if (authUser.mustChangePassword && !allowsForcedPasswordChange) {
      throw new ForbiddenException('Change your temporary password before accessing this resource');
    }
    request.authUser = authUser;
    return true;
  }
}
