import { Controller, Param, ParseEnumPipe, Patch, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ProviderType } from '../../common/provider-status';
import { Authorize } from '../authorization/authorize.decorator';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { AdminProviderStatusService } from './admin-provider-status.service';

@ApiTags('Admin Providers')
@ApiCookieAuth('accessCookie')
@Controller('admin/providers')
export class AdminProviderStatusController {
  constructor(private readonly providers: AdminProviderStatusService) {}

  @Patch(':type/:id/deactivate')
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'Deactivate an airline or hotel provider (ACC-15)' })
  @ApiParam({ name: 'type', enum: ProviderType })
  @ApiParam({ name: 'id', description: 'Provider ID.' })
  @ApiOkResponse({ description: 'Provider deactivated.', schema: { example: { id: '6712f8a64ed426807929a123', providerType: 'airline', status: 'Deactivated' } } })
  @ApiBadRequestResponse({ description: 'Unknown provider type or invalid provider ID.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only administrators may deactivate providers.' })
  @ApiNotFoundResponse({ description: 'Provider not found.' })
  @ApiConflictResponse({ description: 'Provider is already deactivated or changed concurrently.' })
  @ApiServiceUnavailableResponse({ description: 'Provider or notification persistence is unavailable.' })
  deactivate(
    @Param('type', new ParseEnumPipe(ProviderType)) type: ProviderType,
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.providers.deactivate(type, id, request.authUser.id);
  }

  @Patch(':type/:id/reactivate')
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'Reactivate a deactivated airline or hotel provider (ACC-15)' })
  @ApiParam({ name: 'type', enum: ProviderType })
  @ApiParam({ name: 'id', description: 'Provider ID.' })
  @ApiOkResponse({ description: 'Provider reactivated.', schema: { example: { id: '6712f8a64ed426807929a123', providerType: 'hotel', status: 'Active' } } })
  @ApiBadRequestResponse({ description: 'Unknown provider type or invalid provider ID.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only administrators may reactivate providers.' })
  @ApiNotFoundResponse({ description: 'Provider not found.' })
  @ApiConflictResponse({ description: 'Provider is not deactivated or changed concurrently.' })
  @ApiServiceUnavailableResponse({ description: 'Provider persistence is unavailable.' })
  reactivate(
    @Param('type', new ParseEnumPipe(ProviderType)) type: ProviderType,
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.providers.reactivate(type, id, request.authUser.id);
  }
}
