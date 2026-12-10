import { Body, Controller, Delete, Get, Patch, Req, Res, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { AccessTokenGuard } from '../auth/access-token.guard';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { AuthSessionService } from '../auth/auth-session.service';
import { AccountDeactivationService } from './account-deactivation.service';
import { DeactivateAccountDto } from './dto/deactivate-account.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UserProfileService } from './user-profile.service';
import { Authorize } from '../authorization/authorize.decorator';
import { UserRole } from '../auth/schemas/user.schema';

@ApiTags('Users')
@Controller('users/me')
@UseGuards(AccessTokenGuard)
@ApiCookieAuth('accessCookie')
export class UserProfileController {
  constructor(
    private readonly profiles: UserProfileService,
    private readonly accountDeactivation: AccountDeactivationService,
    private readonly authSessions: AuthSessionService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get the authenticated user profile (ACC-09)' })
  @ApiOkResponse({
    description: 'Current user profile without authentication secrets or administrative fields.',
    schema: {
      example: {
        id: '6712f8a64ed426807929a123',
        name: 'Amina Hassan',
        email: 'amina@example.com',
        phoneNumber: '+201012345678',
        preferredCurrency: 'EGP',
        role: 'Registered User',
      },
    },
  })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiNotFoundResponse({ description: 'The authenticated user profile no longer exists.' })
  getCurrentProfile(@Req() request: AuthenticatedRequest) {
    return this.profiles.getCurrentProfile(request.authUser.id);
  }

  @Patch()
  @ApiOperation({ summary: 'Update the authenticated user profile (ACC-09)' })
  @ApiOkResponse({ description: 'Updated profile fields. Protected fields and credentials are omitted.' })
  @ApiBadRequestResponse({
    description: 'Invalid profile fields or no fields supplied. Validation messages identify the rejected fields.',
    schema: {
      example: {
        statusCode: 400,
        message: ['preferredCurrency must match a currency code in the seeded Countries reference data'],
        error: [{
          field: 'preferredCurrency',
          messages: ['preferredCurrency must match a currency code in the seeded Countries reference data'],
        }],
      },
    },
  })
  @ApiServiceUnavailableResponse({
    description: 'Currency updates are unavailable until seeded Countries.csv reference data can be read.',
  })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiNotFoundResponse({ description: 'The authenticated user profile no longer exists.' })
  updateCurrentProfile(
    @Req() request: AuthenticatedRequest,
    @Body() input: UpdateProfileDto,
  ) {
    return this.profiles.updateCurrentProfile(request.authUser.id, input);
  }

  @Delete()
  @Authorize(UserRole.RegisteredUser)
  @ApiOperation({ summary: 'Deactivate the authenticated registered user account (ACC-12)' })
  @ApiOkResponse({
    description: 'Account deactivated, active sessions revoked, and authentication cookies cleared.',
    schema: { example: { message: 'Account deactivated successfully' } },
  })
  @ApiBadRequestResponse({ description: 'Explicit deactivation confirmation is required.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only registered users may deactivate their own accounts.' })
  @ApiConflictResponse({
    description: 'Deactivation is blocked by upcoming confirmed bookings or an invalid account status.',
    schema: {
      example: {
        statusCode: 409,
        message: 'Account cannot be deactivated while upcoming confirmed flight or hotel bookings exist',
      },
    },
  })
  @ApiNotFoundResponse({ description: 'The authenticated user account was not found.' })
  @ApiServiceUnavailableResponse({
    description: 'Database or flight/hotel booking integrations are not configured.',
  })
  async deactivateAccount(
    @Req() request: AuthenticatedRequest,
    @Body() input: DeactivateAccountDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.accountDeactivation.deactivate(request.authUser.id, input);
    const options = this.authSessions.getClearCookieOptions();
    response.clearCookie('access_token', options);
    response.clearCookie('refresh_token', options);
    return result;
  }
}
