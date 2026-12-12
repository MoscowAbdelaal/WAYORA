import { Controller, Delete, Get, Param, Patch, Req } from '@nestjs/common';
import { ApiBadRequestResponse, ApiCookieAuth, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiParam, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { AdminContentModerationService } from './admin-content-moderation.service';
import type { ModeratableContentType } from './dto/moderate-content.dto';

@ApiTags('Admin Content Moderation')
@ApiCookieAuth('accessCookie')
@Controller('admin/content')
export class AdminContentModerationController {
  constructor(private readonly moderation: AdminContentModerationService) {}

  @Get(':type/:id')
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'View supported content, including hidden content, for administrative moderation (GEN-10)' })
  @ApiParam({ name: 'type', enum: ['post', 'comment', 'review', 'itinerary'] })
  @ApiParam({ name: 'id' })
  @ApiOkResponse({ description: 'Sanitized content details for an administrator.' })
  @ApiBadRequestResponse({ description: 'The content type or ID is invalid.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only administrators may view moderated content.' })
  @ApiNotFoundResponse({ description: 'Content not found.' })
  getContent(@Param('type') type: ModeratableContentType, @Param('id') id: string) {
    return this.moderation.getContent(type, id);
  }

  @Patch(':type/:id/hide')
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'Hide supported content from public access (GEN-10)' })
  @ApiParam({ name: 'type', enum: ['post', 'comment', 'review', 'itinerary'] })
  @ApiParam({ name: 'id' })
  @ApiOkResponse({ description: 'Content hidden and audited.' })
  @ApiBadRequestResponse({ description: 'The content type or ID is invalid.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only administrators may moderate content.' })
  @ApiNotFoundResponse({ description: 'Content not found or already hidden.' })
  hide(@Param('type') type: ModeratableContentType, @Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.moderation.hide(request.authUser.id, type, id);
  }

  @Delete(':type/:id')
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'Delete supported content directly (GEN-10)' })
  @ApiParam({ name: 'type', enum: ['post', 'comment', 'review', 'itinerary'] })
  @ApiParam({ name: 'id' })
  @ApiOkResponse({ description: 'Content deleted and audited.' })
  @ApiBadRequestResponse({ description: 'The content type or ID is invalid.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only administrators may moderate content.' })
  @ApiNotFoundResponse({ description: 'Content not found.' })
  remove(@Param('type') type: ModeratableContentType, @Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.moderation.remove(request.authUser.id, type, id);
  }
}
