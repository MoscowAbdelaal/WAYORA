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
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Authorize } from '../authorization/authorize.decorator';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { CreateFlightBookingDto } from './dto/create-flight-booking.dto';
import { FlightBookingService } from './flight-booking.service';
import { FlightBookingSummaryService } from './flight-booking-summary.service';
import { CreateFlightBookingSummaryDto } from './dto/create-flight-booking-summary.dto';

@ApiTags('Flight Bookings')
@Controller('flight-bookings')
export class FlightBookingsController {
  constructor(
    private readonly bookings: FlightBookingService,
    private readonly summaries: FlightBookingSummaryService,
  ) {}

  @Post('summary')
  @Authorize(UserRole.RegisteredUser)
  @ApiOperation({
    summary: 'Preview a flight booking before payment (FLT-21)',
    description:
      'Validates the shared booking draft and returns flight, passenger, cabin, baggage, and server-calculated price details. ' +
      'This preview does not create a booking, reserve inventory, or start a payment hold.',
  })
  @ApiOkResponse({
    description: 'Server-calculated booking summary for review.',
  })
  @ApiBadRequestResponse({
    description:
      'The booking draft or passenger data is incomplete or invalid.',
  })
  @ApiConflictResponse({
    description:
      'A selected flight is no longer bookable or the round-trip pairing is invalid.',
  })
  @ApiServiceUnavailableResponse({
    description: 'Flight or currency data is unavailable.',
  })
  createSummary(@Body() input: CreateFlightBookingSummaryDto) {
    return this.summaries.createSummary(input);
  }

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
