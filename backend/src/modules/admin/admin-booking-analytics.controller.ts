import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { AdminBookingAnalyticsService } from './admin-booking-analytics.service';
import {
  AdminBookingAnalyticsQueryDto,
  AdminBookingAnalyticsResponseDto,
} from './dto/admin-booking-analytics.dto';

@ApiTags('Admin Bookings')
@ApiCookieAuth('accessCookie')
@Controller('admin/bookings/analytics')
export class AdminBookingAnalyticsController {
  constructor(private readonly analytics: AdminBookingAnalyticsService) {}

  @Get()
  @Authorize(UserRole.Administrator)
  @ApiOperation({
    summary: 'Report booking counts and net revenue per provider (BON-01)',
    description:
      'Both dates are inclusive UTC calendar dates applied to booking creation. Revenue sums successful payments less completed refunds for those bookings.',
  })
  @ApiOkResponse({ type: AdminBookingAnalyticsResponseDto })
  @ApiBadRequestResponse({
    description: 'Missing, invalid, or reversed dates.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  @ApiForbiddenResponse({ description: 'Administrator role required.' })
  @ApiServiceUnavailableResponse({
    description: 'The data required for a complete report is unavailable.',
  })
  getAnalytics(@Query() query: AdminBookingAnalyticsQueryDto) {
    return this.analytics.getAnalytics(query);
  }
}
