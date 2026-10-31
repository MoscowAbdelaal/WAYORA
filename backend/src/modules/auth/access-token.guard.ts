import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthSessionService, AuthenticatedUser } from './auth-session.service';
import { readAuthCookie } from './auth-cookie.util';

export interface AuthenticatedRequest extends Request {
  authUser: AuthenticatedUser;
}

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(private readonly authSessions: AuthSessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = readAuthCookie(request, 'access_token');
    if (!token) throw new UnauthorizedException('Authentication required');
    request.authUser = await this.authSessions.authenticateAccessToken(token);
    return true;
  }
}
