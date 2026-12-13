import { Controller, Get } from '@nestjs/common';
import { ApiCookieAuth, ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Authorize } from '../authorization/authorize.decorator';
import { UserRole } from '../auth/schemas/user.schema';
import { AdminSelectionOptionsResponseDto } from './dto/admin-selection-options-response.dto';
import { AdminSelectionOptionsService } from './admin-selection-options.service';

@ApiTags('Admin selection options')
@ApiCookieAuth('accessCookie')
@Controller('admin/selection-options')
export class AdminSelectionOptionsController {
  constructor(private readonly options: AdminSelectionOptionsService) {}

  @Get()
  @Authorize(UserRole.Administrator)
  @ApiOperation({
    summary: 'List accounts and providers for administrative selection controls',
    description: 'Administrator-only read-only directory. Returns the same account fields exposed by ACC-14 plus account IDs required by status actions, and provider IDs/names/status for moderator assignment and provider status actions.',
  })
  @ApiOkResponse({ type: AdminSelectionOptionsResponseDto, description: 'Selectable accounts, airlines, and hotels.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only administrators may access this directory.' })
  @ApiServiceUnavailableResponse({ description: 'Directory persistence is unavailable.' })
  list() {
    return this.options.list();
  }
}
