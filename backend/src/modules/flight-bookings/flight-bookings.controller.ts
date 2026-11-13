import { Body, Controller, Post, Req } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiCreatedResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { Authorize } from '../authorization/authorize.decorator';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { CreateFlightBookingDto } from './dto/create-flight-booking.dto';
import { FlightBookingService } from './flight-booking.service';

@ApiTags('Flight Bookings')
@Controller('flight-bookings')
export class FlightBookingsController {
  constructor(private readonly bookings: FlightBookingService) {}

  @Post()
  @Authorize(UserRole.RegisteredUser)
  @ApiOperation({
    summary: 'Create a flight booking with passenger and baggage details (FLT-19, FLT-21)',
    description:
      'Creates a Pending Payment booking for the authenticated registered user. One seat is reserved per passenger ' +
      'atomically with the booking record for 10 minutes. Extra baggage is checked against the cabin override or airline ' +
      'default; the current cabin and baggage prices are snapshotted in the total. Payment processing and confirmation ' +
      'are handled by the payment workflow.',
  })
  @ApiCreatedResponse({ description: 'Pending Payment booking and its passenger details.' })
  @ApiBadRequestResponse({ description: 'Passenger, flight or baggage input is invalid.' })
  @ApiConflictResponse({ description: 'Flight is not bookable, airline inactive or cabin has insufficient seats.' })
  @ApiServiceUnavailableResponse({ description: 'Database, flight inventory or platform currency is unavailable.' })
  create(@Req() request: AuthenticatedRequest, @Body() input: CreateFlightBookingDto) {
    return this.bookings.create(request.authUser.id, input);
  }
}
