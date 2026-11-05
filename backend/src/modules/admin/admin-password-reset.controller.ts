import { Body, Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Authorize } from '../authorization/authorize.decorator';
import { UserRole } from '../auth/schemas/user.schema';
import { AdminPasswordResetService } from './admin-password-reset.service';
import { AdminPasswordResetDto } from './dto/admin-password-reset.dto';

@ApiTags('Admin Accounts')
@ApiCookieAuth('accessCookie')
@Controller('admin/users')
export class AdminPasswordResetController {
  constructor(private readonly passwordResets: AdminPasswordResetService) {}

  @Post(':id/reset-password')
  @HttpCode(HttpStatus.OK)
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'Set a temporary password for a user or moderator (ACC-07a)' })
  @ApiBody({ type: AdminPasswordResetDto })
  @ApiOkResponse({
    description: 'Temporary password stored as a salted hash; next login requires a password change.',
    schema: {
      example: {
        message: 'Temporary password set. The account holder must change it after logging in.',
      },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid target ID, unsupported target role, or invalid temporary password.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only administrators may reset other accounts.' })
  @ApiNotFoundResponse({ description: 'Target account not found.' })
  @ApiConflictResponse({ description: 'Target account changed during the reset operation.' })
  @ApiServiceUnavailableResponse({ description: 'Password reset requires a configured database connection.' })
  resetPassword(@Param('id') id: string, @Body() input: AdminPasswordResetDto) {
    return this.passwordResets.resetPassword(id, input);
  }
}
