import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Authorize } from '../authorization/authorize.decorator';
import { UserRole } from '../auth/schemas/user.schema';
import { AdminBookingsService } from './admin-bookings.service';
import { AdminBookingType } from './booking-read-repository';
import { ListAdminBookingsQueryDto } from './dto/list-admin-bookings-query.dto';

@ApiTags('Admin Bookings')
@ApiCookieAuth('accessCookie')
@Controller('admin/bookings')
export class AdminBookingsController {
  constructor(private readonly bookings: AdminBookingsService) {}

  @Get()
  @Authorize(UserRole.Administrator)
  @ApiOperation({ summary: 'Read-only list of flight bookings and hotel reservations (ACC-17)' })
  @ApiQuery({ name: 'bookingType', required: false, enum: AdminBookingType })
  @ApiQuery({ name: 'status', required: false, description: 'Status value passed through to source booking modules.' })
  @ApiQuery({ name: 'dateFrom', required: false, description: 'Inclusive ISO 8601 lower bound for service-date overlap.' })
  @ApiQuery({ name: 'dateTo', required: false, description: 'Inclusive ISO 8601 upper bound for service-date overlap.' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20, description: 'Maximum 100.' })
  @ApiOkResponse({
    description:
      'Read-only booking page; no matches return bookings: [] with zero pagination totals. Each amount contains value and the configured platform currency code; status values are supplied unchanged by the flight and hotel modules.',
    schema: {
      type: 'object',
      properties: {
        bookings: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              amount: {
                type: 'object',
                properties: {
                  value: { type: 'number' },
                  currency: { type: 'string', description: 'The configured PLATFORM_CURRENCY code.' },
                },
              },
            },
          },
        },
        pagination: { type: 'object' },
      },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid filter values or dateFrom later than dateTo.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only administrators may list bookings.' })
  @ApiServiceUnavailableResponse({ description: 'Flight or hotel read adapters are not configured.' })
  listBookings(@Query() query: ListAdminBookingsQueryDto) {
    return this.bookings.listBookings(query);
  }
}
