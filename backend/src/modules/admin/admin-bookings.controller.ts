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
    description: 'Read-only booking page. Status values are supplied unchanged by the flight and hotel modules.',
    schema: {
      example: {
        bookings: [
          {
            bookingType: 'flight',
            bookingReference: 'WAY-ABC123',
            user: { id: '6712f8a64ed426807929a123', name: 'Amina Hassan' },
            provider: { id: '6712f8a64ed426807929a456', name: 'Example Airline' },
            dates: { startDate: '2026-12-01T08:00:00.000Z', endDate: '2026-12-01T12:00:00.000Z' },
            amount: { value: 450, currency: 'USD' },
            status: 'Confirmed',
          },
        ],
        pagination: {
          page: 1,
          limit: 20,
          total: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    },
    examples: {
      populated: {
        summary: 'Page containing bookings',
        value: {
          bookings: [{
            bookingType: 'flight',
            bookingReference: 'WAY-ABC123',
            user: { id: '6712f8a64ed426807929a123', name: 'Amina Hassan' },
            provider: { id: '6712f8a64ed426807929a456', name: 'Example Airline' },
            dates: { startDate: '2026-12-01T08:00:00.000Z', endDate: '2026-12-01T12:00:00.000Z' },
            amount: { value: 450, currency: 'USD' },
            status: 'Confirmed',
          }],
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false },
        },
      },
      empty: {
        summary: 'No bookings match the filters',
        value: {
          bookings: [],
          pagination: { page: 1, limit: 20, total: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: false },
        },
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
