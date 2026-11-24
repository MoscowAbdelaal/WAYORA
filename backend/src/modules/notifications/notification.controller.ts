import { Controller, Get, Param, Patch, Req } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Authorize } from '../authorization/authorize.decorator';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { NotificationService } from './notification.service';

@ApiTags('Notifications')
@ApiCookieAuth('accessCookie')
@Controller('notifications')
@Authorize()
export class NotificationController {
  constructor(private readonly notifications: NotificationService) {}

  @Get()
  @ApiOperation({ summary: "Get the authenticated user's notifications" })
  @ApiOkResponse({ description: 'Notifications ordered from newest to oldest. SMTP delivery, when configured, does not change this in-app response or fail the request.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  list(@Req() request: AuthenticatedRequest) {
    return this.notifications.listForUser(request.authUser.id);
  }

  @Get('unread-count')
  @ApiOperation({ summary: "Get the authenticated user's unread notification count" })
  @ApiOkResponse({ schema: { example: { count: 2 } } })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  unreadCount(@Req() request: AuthenticatedRequest) {
    return this.notifications.getUnreadCount(request.authUser.id);
  }

  @Patch(':notificationId/read')
  @ApiOperation({ summary: 'Mark one of the authenticated user’s notifications as read' })
  @ApiParam({ name: 'notificationId', description: 'Notification MongoDB identifier.' })
  @ApiOkResponse({ description: 'The notification with its updated read state.' })
  @ApiNotFoundResponse({ description: 'The notification does not exist or belongs to another user.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  markAsRead(
    @Param('notificationId') notificationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.notifications.markAsRead(notificationId, request.authUser.id);
  }
}
