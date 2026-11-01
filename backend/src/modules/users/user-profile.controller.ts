import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AccessTokenGuard } from '../auth/access-token.guard';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UserProfileService } from './user-profile.service';

@ApiTags('Users')
@Controller('users/me')
@UseGuards(AccessTokenGuard)
@ApiCookieAuth('accessCookie')
export class UserProfileController {
  constructor(private readonly profiles: UserProfileService) {}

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
        message: ['preferredCurrency must be one of: USD, EUR, GBP, EGP, SAR, AED'],
        error: 'Bad Request',
      },
    },
  })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiNotFoundResponse({ description: 'The authenticated user profile no longer exists.' })
  updateCurrentProfile(
    @Req() request: AuthenticatedRequest,
    @Body() input: UpdateProfileDto,
  ) {
    return this.profiles.updateCurrentProfile(request.authUser.id, input);
  }
}
