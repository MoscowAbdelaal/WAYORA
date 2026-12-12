import { Body, Controller, Param, Patch, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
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
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { FLIGHT_STATUS_CONFLICT_DOC } from '../flights/flight-status';
import { SelectSeatDto } from './dto/select-seat.dto';
import { SelectedSeatResponseDto } from './dto/selected-seat-response.dto';
import { FlightBookingSeatsService } from './flight-booking-seats.service';

@ApiTags('Flight Bookings')
@Controller('flight-bookings')
export class FlightBookingSeatsController {
  constructor(private readonly seats: FlightBookingSeatsService) {}

  @Patch(':id/seat')
  @Authorize(UserRole.RegisteredUser)
  @ApiOperation({
    summary: 'Select or change a seat for a passenger on one booking segment (FLT-28)',
    description:
      'Optional bonus requirement FLT-28. Assigns a seat in the selected booking segment to one passenger of the authenticated ' +
      "registered user's own booking. Allowed while the booking is Pending Payment with an unexpired hold, or " +
      'Confirmed, and the flight is effectively Scheduled with an active airline. Selection is free; one seat per ' +
      'passenger per booking segment. Selecting a different seat releases the passenger\'s previous seat on that ' +
      'segment in the same transaction; ' +
      're-selecting the current seat changes nothing.\n\n' +
      'Availability is checked when the request is submitted, not when the seat map was loaded: a seat taken in the ' +
      'meantime returns 409. Seats of expired, cancelled or completed bookings are free again.\n\n' +
      'The optional direction is outbound or return (defaults to outbound); round-trip passengers can select one seat per segment. ' +
      'Seat IDs are a row number plus a letter (e.g. `12A`), numbered per cabin; GET /api/flights/{id}/seats lists ' +
      "them. `passengerId` is the passenger's `_id` from the booking's `passengers` array.",
  })
  @ApiParam({ name: 'id', description: 'Flight booking ID' })
  @ApiOkResponse({ type: SelectedSeatResponseDto, description: 'The seat now assigned to the passenger.' })
  @ApiBadRequestResponse({ description: 'Invalid body: passengerId is not an ID or seatId is not like `12A` (field-level errors).' })
  @ApiUnauthorizedResponse({ description: 'Not signed in.' })
  @ApiForbiddenResponse({ description: 'Not a registered user, or the booking belongs to another user.' })
  @ApiNotFoundResponse({
    description:
      'Booking not found; passenger not on this booking (field passengerId); seat not in the booking\'s cabin layout ' +
      '(field seatId); or the flight no longer exists.',
  })
  @ApiConflictResponse({
    description:
      'Seat no longer available (field seatId); the booking is not Pending Payment with an active hold or Confirmed; ' +
      `the airline is inactive; or the seat was removed by a seat-count change. ${FLIGHT_STATUS_CONFLICT_DOC}`,
  })
  @ApiServiceUnavailableResponse({ description: 'The database is not configured.' })
  select(
    @Req() request: AuthenticatedRequest,
    @Param('id') bookingId: string,
    @Body() input: SelectSeatDto,
  ): Promise<SelectedSeatResponseDto> {
    return this.seats.selectSeat(request.authUser, bookingId, input);
  }
}
