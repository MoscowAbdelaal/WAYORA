import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  EmailAddressDto,
  EmailTokenDto,
} from './dto/email-token.dto';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AccessTokenGuard } from './access-token.guard';
import type { AuthenticatedRequest } from './access-token.guard';
import { AuthSessionService, IssuedTokens } from './auth-session.service';
import { readAuthCookie } from './auth-cookie.util';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { AllowForcedPasswordChange } from './allow-forced-password-change.decorator';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly authSessions: AuthSessionService,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register a guest account (ACC-01)' })
  @ApiCreatedResponse({
    description: 'Account created. Password and other authentication secrets are omitted.',
    schema: {
      example: {
        id: '6712f8a64ed426807929a123',
        name: 'Amina Hassan',
        email: 'amina@example.com',
        emailVerified: false,
        termsAndPrivacyConsent: true,
        createdAt: '2026-10-31T10:00:00.000Z',
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Invalid fields. The message array identifies the rejected field and rule.',
    schema: {
      example: {
        statusCode: 400,
        message: ['password must be longer than or equal to 8 characters'],
        error: 'Bad Request',
      },
    },
  })
  @ApiConflictResponse({
    description: 'The email address is already registered.',
    schema: {
      example: {
        statusCode: 409,
        message: 'Email is already registered',
        error: [{ field: 'email', messages: ['email must be unique'] }],
      },
    },
  })
  @ApiServiceUnavailableResponse({
    description: 'Registration requires a configured database connection.',
  })
  register(@Body() input: RegisterDto) {
    return this.authService.register(input);
  }
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Verify a registered email address (ACC-02)',
    description:
      'Verifies an email address using a valid, unused verification token. ' +
      'The token expires after 24 hours.',
  })
  @ApiOkResponse({
    description: 'Email address verified successfully.',
    schema: {
      example: {
        message: 'Email address verified successfully',
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'The verification token is invalid, expired, or already used.',
    schema: {
      example: {
        statusCode: 400,
        message: 'Verification link is invalid, expired, or already used',
        error: 'Bad Request',
      },
    },
  })
  verifyEmail(@Body() input: EmailTokenDto) {
    return this.authService.verifyEmail(input.token);
  }
  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Resend the email verification link (ACC-02)',
    description:
      'Sends a new verification link if the account exists and is not verified. ' +
      'The response does not reveal whether an email address is registered.',
  })
  @ApiOkResponse({
    description: 'The request was processed.',
    schema: {
      example: {
        message:
          'If the account requires verification, a verification link will be sent.',
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'The supplied email address is invalid.',
  })
  resendVerificationEmail(@Body() input: EmailAddressDto) {
    return this.authService.resendVerificationEmail(input.email);
  }
  
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log in, set secure cookies, and safely resume an application route (ACC-04, ACC-05, ACC-10)' })
  @ApiOkResponse({
    description: 'Authenticated user profile. Access and refresh tokens are set as httpOnly cookies. When a valid returnTo route is supplied, it is echoed so the frontend can resume that route.',
    headers: {
      'Set-Cookie': {
        description: 'HttpOnly access_token and refresh_token cookies; Secure in production; SameSite=Strict.',
        schema: { type: 'string' },
      },
    },
    schema: {
      example: {
        id: '6712f8a64ed426807929a123',
        name: 'Amina Hassan',
        email: 'amina@example.com',
        role: 'Registered User',
        mustChangePassword: false,
        returnTo: '/flight-bookings/hold?flightId=6712f8a64ed426807929a123',
      },
    },
  })
  @ApiUnauthorizedResponse({ description: 'Invalid email or password.' })
  @ApiForbiddenResponse({ description: 'The account is suspended or deactivated.' })
  @ApiTooManyRequestsResponse({ description: 'The account is locked for 15 minutes after five failed logins.' })
  @ApiBadRequestResponse({ description: 'Invalid login request fields or an unsafe/unsupported returnTo application route.' })
  async login(
    @Body() input: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authSessions.login(input);
    this.setAuthCookies(response, result);
    return {
      ...result.user,
      ...(result.returnTo ? { returnTo: result.returnTo } : {}),
    };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('refreshCookie')
  @ApiOperation({ summary: 'Rotate the refresh token and issue a new access cookie (ACC-06)' })
  @ApiOkResponse({
    description: 'New authentication cookies are set; tokens are not returned in the body.',
    headers: {
      'Set-Cookie': {
        description: 'Rotated HttpOnly access_token and refresh_token cookies.',
        schema: { type: 'string' },
      },
    },
  })
  @ApiUnauthorizedResponse({ description: 'The refresh token is invalid, expired, revoked, or idle.' })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const refreshToken = readAuthCookie(request, 'refresh_token');
    if (!refreshToken) {
      this.clearAuthCookies(response);
      throw new UnauthorizedException('Refresh token required');
    }
    try {
      const result = await this.authSessions.refresh(refreshToken);
      this.setAuthCookies(response, result);
      return result.user;
    } catch (error) {
      this.clearAuthCookies(response);
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('refreshCookie')
  @ApiOperation({ summary: 'Revoke the refresh token and clear authentication cookies (ACC-06)' })
  @ApiOkResponse({ schema: { example: { message: 'Logged out successfully' } } })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const refreshToken = readAuthCookie(request, 'refresh_token');
    const result = await this.authSessions.logout(refreshToken);
    this.clearAuthCookies(response);
    return result;
  }

  @Get('me')
  @UseGuards(AccessTokenGuard)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Get the authenticated user and extend idle activity (ACC-19)' })
  @ApiOkResponse({ description: 'Authenticated profile, including whether a password change is required.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing, invalid, revoked, or idle.' })
  getCurrentUser(@Req() request: AuthenticatedRequest) {
    return request.authUser;
  }

  @Patch('change-password')
  @UseGuards(AccessTokenGuard)
  @AllowForcedPasswordChange()
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Change the authenticated user password (ACC-08)' })
  @ApiOkResponse({
    description: 'Password changed and existing sessions revoked. The user must log in again.',
    schema: { example: { message: 'Password changed successfully. Please log in again.' } },
  })
  @ApiBadRequestResponse({
    description: 'Invalid new password. Validation messages identify the rejected field.',
    schema: {
      example: {
        statusCode: 400,
        message: ['newPassword must contain at least one letter and one digit'],
        error: 'Bad Request',
      },
    },
  })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid, or currentPassword is incorrect.' })
  @ApiNotFoundResponse({ description: 'The authenticated account no longer exists.' })
  async changePassword(
    @Req() request: AuthenticatedRequest,
    @Body() input: ChangePasswordDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authSessions.changePassword(request.authUser.id, input);
    this.clearAuthCookies(response);
    return result;
  }

  private setAuthCookies(response: Response, tokens: IssuedTokens): void {
    response.cookie(
      'access_token',
      tokens.accessToken,
      this.authSessions.getCookieOptions(tokens.accessTokenTtlSeconds),
    );
    response.cookie(
      'refresh_token',
      tokens.refreshToken,
      this.authSessions.getCookieOptions(tokens.refreshTokenTtlSeconds),
    );
  }

  private clearAuthCookies(response: Response): void {
    const options = this.authSessions.getClearCookieOptions();
    response.clearCookie('access_token', options);
    response.clearCookie('refresh_token', options);
  }
}
