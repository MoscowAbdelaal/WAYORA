import { createHmac, timingSafeEqual } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import { UserRole } from './schemas/user.schema';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  role: UserRole;
  iat: number;
  exp: number;
}

export interface RefreshTokenPayload {
  sub: string;
  sid: string;
  jti: string;
  iat: number;
  exp: number;
}

export function signAccessToken(
  payload: AccessTokenPayload,
  secret: string,
): string {
  return signToken(payload, secret);
}

export function signRefreshToken(
  payload: RefreshTokenPayload,
  secret: string,
): string {
  return signToken(payload, secret);
}

function signToken(payload: object, secret: string): string {
  const header = encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = encode(JSON.stringify(payload));
  const input = `${header}.${body}`;
  const signature = createHmac('sha256', secret).update(input).digest('base64url');
  return `${input}.${signature}`;
}

export function verifyAccessToken(
  token: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): AccessTokenPayload {
  const payload = verifyToken<AccessTokenPayload>(token, secret, nowSeconds);
  if (!Object.values(UserRole).includes(payload.role)) {
    throw new UnauthorizedException('Invalid or expired session');
  }
  return payload;
}

export function verifyRefreshToken(
  token: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): RefreshTokenPayload {
  const payload = verifyToken<RefreshTokenPayload>(token, secret, nowSeconds);
  if (typeof payload.jti !== 'string' || !payload.jti) {
    throw new UnauthorizedException('Invalid or expired refresh token');
  }
  return payload;
}

function verifyToken<T extends { sub: string; sid: string; iat: number; exp: number }>(
  token: string,
  secret: string,
  nowSeconds: number,
): T {
  const [header, body, signature, extra] = token.split('.');
  if (!header || !body || !signature || extra !== undefined) {
    throw new UnauthorizedException('Invalid or expired session');
  }

  const input = `${header}.${body}`;
  const expected = createHmac('sha256', secret).update(input).digest();
  let provided: Buffer;
  try {
    provided = Buffer.from(signature, 'base64url');
  } catch {
    throw new UnauthorizedException('Invalid or expired session');
  }
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    throw new UnauthorizedException('Invalid or expired session');
  }

  let payload: T;
  try {
    const parsedHeader = JSON.parse(Buffer.from(header, 'base64url').toString('utf8')) as {
      alg?: string;
      typ?: string;
    };
    if (parsedHeader.alg !== 'HS256' || parsedHeader.typ !== 'JWT') {
      throw new Error('Unsupported token header');
    }
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
  } catch {
    throw new UnauthorizedException('Invalid or expired session');
  }

  if (
    typeof payload.sub !== 'string' ||
    typeof payload.sid !== 'string' ||
    typeof payload.exp !== 'number' ||
    typeof payload.iat !== 'number' ||
    payload.exp <= nowSeconds
  ) {
    throw new UnauthorizedException('Invalid or expired session');
  }
  return payload;
}

function encode(value: string): string {
  return Buffer.from(value).toString('base64url');
}
