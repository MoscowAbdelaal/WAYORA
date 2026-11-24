import { Body, Controller, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Authorize } from '../authorization/authorize.decorator';
import { UserRole } from '../auth/schemas/user.schema';
import { AdminModeratorsService } from './admin-moderators.service';
import { CreateModeratorDto } from './dto/create-moderator.dto';

@ApiTags('Admin Accounts')
@ApiCookieAuth('accessCookie')
@Controller('admin/moderators')
export class AdminModeratorsController {
  constructor(private readonly moderators: AdminModeratorsService) {}

  @Post()
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'Create a hotel or airline moderator (ACC-13)' })
  @ApiBody({ type: CreateModeratorDto })
  @ApiCreatedResponse({
    description: 'Moderator created with a temporary password; when SMTP is configured, an invitation email is sent to the account address. The account holder must change the temporary password after login.',
    schema: {
      example: {
        id: '6712f8a64ed426807929a123',
        name: 'Amina Hassan',
        email: 'amina.moderator@example.com',
        role: 'Airline Moderator',
        status: 'Active',
        assignedProviderId: '6712f8a64ed426807929a456',
        mustChangePassword: true,
        registrationDate: '2026-11-04T10:30:00.000Z',
      },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid fields, role, provider association, or temporary password.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only administrators may create moderator accounts.' })
  @ApiConflictResponse({ description: 'An account already uses the submitted email address.' })
  @ApiServiceUnavailableResponse({ description: 'The database or provider profiles are unavailable.' })
  createModerator(@Body() input: CreateModeratorDto) {
    return this.moderators.createModerator(input);
  }
}
