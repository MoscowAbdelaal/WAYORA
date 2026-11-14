import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Authorize } from '../authorization/authorize.decorator';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { CreateFlightBookingDto } from './dto/create-flight-booking.dto';
import { FlightBookingService } from './flight-booking.service';

@ApiTags('Flight Bookings')
@Controller('flight-bookings')
export class FlightBookingsController {
  constructor(private readonly bookings: FlightBookingService) {}

  @Post(['', 'hold'])
  @Authorize(UserRole.RegisteredUser)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Stable key for safely retrying this booking request (1–128 printable ASCII characters).',
  })
  @ApiOperation({
    summary: 'Create an idempotent flight seat hold (FLT-22)',
    description:
      'Creates one Pending Payment booking for the authenticated registered user. Send a stable Idempotency-Key for safe retries. ' +
      'A round-trip request reserves both segments atomically. Every hold expires after 10 minutes. Extra baggage and cabin prices ' +
      'are validated and snapshotted; payment processing is separate.',
  })
  @ApiCreatedResponse({
    description: 'Pending Payment booking and its passenger details.',
  })
  @ApiBadRequestResponse({
    description:
      'Idempotency-Key, passenger, flight or baggage input is invalid.',
  })
  @ApiConflictResponse({
    description:
      'Flight is not bookable, airline inactive or cabin has insufficient seats.',
  })
  @ApiServiceUnavailableResponse({
    description:
      'Database, flight inventory or platform currency is unavailable.',
  })
  create(
    @Req() request: AuthenticatedRequest,
    @Body() input: CreateFlightBookingDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    if (!idempotencyKey)
      throw new BadRequestException(
        'A valid Idempotency-Key header is required',
      );
    return this.bookings.create(request.authUser.id, input, idempotencyKey);
  }
}
