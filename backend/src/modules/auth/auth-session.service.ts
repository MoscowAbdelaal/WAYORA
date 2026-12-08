import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes } from 'node:crypto';
import { Model, Types } from 'mongoose';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from './auth-token.util';
import { hashPassword, verifyPassword } from './password-hasher';
import { AuthSession } from './schemas/auth-session.schema';
import { AccountStatus, User, UserDocument, UserRole } from './schemas/user.schema';
import { normalizeReturnTo } from './return-to.util';

const MAX_LOGIN_FAILURES = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  mustChangePassword: boolean;
  emailVerified?: boolean;
  /** Hotel or airline id stored on the account. Authorization still reloads this on each change. */
  assignedProviderId?: string | null;
}

export interface IssuedTokens {
  user: AuthenticatedUser;
  returnTo?: string;
  accessToken: string;
  refreshToken: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
}

@Injectable()
export class AuthSessionService {
  constructor(
    private readonly config: ConfigService,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional() @InjectModel(AuthSession.name)
    private readonly sessions?: Model<AuthSession>,
  ) {}

  async login(input: LoginDto): Promise<IssuedTokens> {
    const { users, sessions } = this.requirePersistence();
    const settings = this.authSettings();
    const returnTo = normalizeReturnTo(input.returnTo);
    const email = input.email.trim().toLowerCase();
    const user = await users
      .findOne({ email })
      .select('+passwordHash +failedLoginAttempts +lockUntil');

    const now = new Date();
    if (user?.lockUntil && user.lockUntil > now) {
      throw new HttpException({
        message: 'Account is temporarily locked after too many failed login attempts',
        lockedUntil: user.lockUntil.toISOString(),
      }, HttpStatus.TOO_MANY_REQUESTS);
    }

    if (!user) {
      await hashPassword(input.password);
      throw new UnauthorizedException('Invalid email or password');
    }
    if (!(await verifyPassword(input.password, user.passwordHash))) {
      await this.recordFailedLogin(user.id);
      throw new UnauthorizedException('Invalid email or password');
    }

    const accountStatus = user.status ?? AccountStatus.Active;
    if (accountStatus === AccountStatus.Suspended) {
      throw new ForbiddenException('Account suspended');
    }
    if (accountStatus === AccountStatus.Deactivated) {
      throw new ForbiddenException('Account deactivated');
    }

    await users.updateOne(
      { _id: user._id },
      { $set: { failedLoginAttempts: 0, lockUntil: null } },
    );

    const sessionId = new Types.ObjectId();
    const issuedAt = Math.floor(now.getTime() / 1000);
    const refreshToken = signRefreshToken(
      {
        sub: user.id,
        sid: sessionId.toString(),
        jti: randomBytes(32).toString('base64url'),
        iat: issuedAt,
        exp: issuedAt + settings.refreshTtlSeconds,
      },
      settings.refreshSecret,
    );
    const session = await sessions.create({
      _id: sessionId,
      userId: user._id,
      refreshTokenHash: hashToken(refreshToken),
      lastActivityAt: now,
      expiresAt: new Date(now.getTime() + settings.refreshTtlSeconds * 1000),
    });
    const accessToken = this.createAccessToken(
      user.id,
      session.id,
      user.role ?? UserRole.RegisteredUser,
      settings.secret,
      settings.accessTtlSeconds,
      now,
    );

    return {
      user: toPublicUser(user),
      ...(returnTo ? { returnTo } : {}),
      accessToken,
      refreshToken,
      accessTokenTtlSeconds: settings.accessTtlSeconds,
      refreshTokenTtlSeconds: settings.refreshTtlSeconds,
    };
  }

  async refresh(refreshToken: string): Promise<IssuedTokens> {
    const { users, sessions } = this.requirePersistence();
    const settings = this.authSettings();
    const now = new Date();
    const refreshPayload = verifyRefreshToken(
      refreshToken,
      settings.refreshSecret,
      Math.floor(now.getTime() / 1000),
    );
    const rotatedRefreshToken = signRefreshToken(
      {
        ...refreshPayload,
        jti: randomBytes(32).toString('base64url'),
      },
      settings.refreshSecret,
    );
    const session = await sessions.findOneAndUpdate(
      {
        _id: refreshPayload.sid,
        userId: refreshPayload.sub,
        refreshTokenHash: hashToken(refreshToken),
        revokedAt: null,
        expiresAt: { $gt: now },
        lastActivityAt: { $gt: new Date(now.getTime() - IDLE_TIMEOUT_MS) },
      },
      {
        $set: {
          refreshTokenHash: hashToken(rotatedRefreshToken),
          lastActivityAt: now,
        },
      },
      { returnDocument: 'after' },
    );
    if (!session) throw new UnauthorizedException('Invalid or expired refresh token');

    const user = await users.findById(session.userId);
    if (!user || (user.status ?? AccountStatus.Active) !== AccountStatus.Active) {
      await sessions.updateOne({ _id: session._id }, { $set: { revokedAt: now } });
      throw new ForbiddenException('Account is not active');
    }

    return {
      user: toPublicUser(user),
      accessToken: this.createAccessToken(
        user.id,
        session.id,
        user.role ?? UserRole.RegisteredUser,
        settings.secret,
        settings.accessTtlSeconds,
        now,
      ),
      refreshToken: rotatedRefreshToken,
      accessTokenTtlSeconds: settings.accessTtlSeconds,
      refreshTokenTtlSeconds: Math.max(
        0,
        Math.floor((session.expiresAt.getTime() - now.getTime()) / 1000),
      ),
    };
  }

  async logout(refreshToken?: string): Promise<{ message: string }> {
    if (refreshToken && this.sessions) {
      await this.sessions.updateOne(
        { refreshTokenHash: hashToken(refreshToken), revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
    }
    return { message: 'Logged out successfully' };
  }

  async changePassword(userId: string, input: ChangePasswordDto): Promise<{ message: string }> {
    const { users, sessions } = this.requirePersistence();
    const user = await users.findById(userId).select('+passwordHash');
    if (!user) throw new NotFoundException('Authenticated account not found');
    if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const passwordHash = await hashPassword(input.newPassword);
    await users.updateOne(
      { _id: user._id },
      { $set: { passwordHash, mustChangePassword: false } },
    );
    await sessions.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    return { message: 'Password changed successfully. Please log in again.' };
  }

  async authenticateAccessToken(token: string): Promise<AuthenticatedUser> {
    const { users, sessions } = this.requirePersistence();
    const { secret } = this.authSettings();
    const now = new Date();
    const payload = verifyAccessToken(token, secret, Math.floor(now.getTime() / 1000));
    const session = await sessions.findOneAndUpdate(
      {
        _id: payload.sid,
        userId: payload.sub,
        revokedAt: null,
        expiresAt: { $gt: now },
        lastActivityAt: { $gt: new Date(now.getTime() - IDLE_TIMEOUT_MS) },
      },
      { $set: { lastActivityAt: now } },
      { returnDocument: 'after' },
    );
    if (!session) throw new UnauthorizedException('Invalid or expired session');

    const user = await users.findById(payload.sub);
    if (!user || (user.status ?? AccountStatus.Active) !== AccountStatus.Active) {
      throw new UnauthorizedException('Invalid or expired session');
    }
    return toPublicUser(user);
  }

  getCookieOptions(maxAgeSeconds: number) {
    return {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict' as const,
      path: '/api',
      maxAge: maxAgeSeconds * 1000,
    };
  }

  getClearCookieOptions() {
    return {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict' as const,
      path: '/api',
    };
  }

  private async recordFailedLogin(userId: string): Promise<void> {
    if (!this.users) return;
    const now = new Date();
    const updated = await this.users.findOneAndUpdate(
      { _id: userId },
      { $inc: { failedLoginAttempts: 1 } },
      { returnDocument: 'after' },
    ).select('+failedLoginAttempts');

    if (updated && updated.failedLoginAttempts >= MAX_LOGIN_FAILURES) {
      const lockUntil = new Date(now.getTime() + LOCKOUT_DURATION_MS);
      await this.users.updateOne(
        {
          _id: userId,
          failedLoginAttempts: { $gte: MAX_LOGIN_FAILURES },
          $or: [{ lockUntil: null }, { lockUntil: { $lte: now } }],
        },
        { $set: { lockUntil } },
      );
      throw new HttpException({
        message: 'Account is temporarily locked after too many failed login attempts',
        lockedUntil: lockUntil.toISOString(),
      }, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private createAccessToken(
    userId: string,
    sessionId: string,
    role: UserRole,
    secret: string,
    ttlSeconds: number,
    now: Date,
  ): string {
    const issuedAt = Math.floor(now.getTime() / 1000);
    return signAccessToken(
      {
        sub: userId,
        sid: sessionId,
        role,
        iat: issuedAt,
        exp: issuedAt + ttlSeconds,
      },
      secret,
    );
  }

  private requirePersistence() {
    if (!this.users || !this.sessions) {
      throw new ServiceUnavailableException(
        'Authentication is unavailable because the database is not configured',
      );
    }
    return { users: this.users, sessions: this.sessions };
  }

  private authSettings() {
    const secret = this.config.get<string>('jwt.secret') ?? '';
    const refreshSecret = this.config.get<string>('jwt.refreshSecret') ?? '';
    const accessTtlSeconds = parseTtl(this.config.get<string>('jwt.expiresIn') ?? '15m');
    const refreshTtlSeconds = parseTtl(
      this.config.get<string>('jwt.refreshExpiresIn') ?? '7d',
    );
    if (secret.length < 32 || refreshSecret.length < 32) {
      throw new ServiceUnavailableException(
        'Authentication is unavailable until JWT secrets of at least 32 characters are configured',
      );
    }
    return { secret, refreshSecret, accessTtlSeconds, refreshTtlSeconds };
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function parseTtl(value: string): number {
  const match = /^(\d+)(s|m|h|d)$/.exec(value);
  if (!match) {
    throw new ServiceUnavailableException('JWT expiration settings must use s, m, h, or d');
  }
  const quantity = Number(match[1]);
  const multiplier = { s: 1, m: 60, h: 3600, d: 86400 }[match[2] as 's' | 'm' | 'h' | 'd'];
  if (quantity <= 0) throw new ServiceUnavailableException('JWT expiration must be positive');
  return quantity * multiplier;
}

function toPublicUser(user: UserDocument): AuthenticatedUser {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role ?? UserRole.RegisteredUser,
    mustChangePassword: Boolean(user.mustChangePassword),
    ...(user.emailVerified !== undefined ? { emailVerified: user.emailVerified } : {}),
    ...(user.assignedProviderId ? { assignedProviderId: user.assignedProviderId.toString() } : {}),
  };
}
