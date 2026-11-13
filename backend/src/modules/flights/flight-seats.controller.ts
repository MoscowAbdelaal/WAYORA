import { Controller, Get, Header, Param } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SeatMapResponseDto } from './dto/seat-map-response.dto';
import { FlightSeatsService } from './flight-seats.service';

/** Seat map for seat selection (FLT-28, optional bonus requirement). */
@ApiTags('Flights')
@Controller('flights')
export class FlightSeatsController {
  constructor(private readonly seats: FlightSeatsService) {}

  @Get(':id/seats')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Seat map of a flight: which seats are available, per cabin (FLT-28, optional, public)',
    description:
      'Optional bonus requirement FLT-28. Not listed in the project description; it supports PATCH ' +
      '/api/flight-bookings/:id/seat by showing which seats can be chosen. Public, like flight details (FLT-17): ' +
      'it reveals only whether each seat is available, never who holds it.\n\n' +
      '**Visibility:** same as GET /api/flights/{id}: only effectively Scheduled flights of active airlines; hidden, ' +
      'unknown and malformed IDs all return the same 404.\n\n' +
      "**Seat IDs:** row number + letter, e.g. `12A`, numbered from row 1 **within each cabin**, so a seat is " +
      'identified by cabinId + seatId. The layout is generated from the cabin\'s configured seat count: First and ' +
      'Business rows have seats A C D F, Premium Economy and Economy rows A-F; the last row may be partial.\n\n' +
      '**available:** false while a passenger of a Confirmed booking, or of a Pending Payment booking whose hold ' +
      'has not expired, holds the seat; seats of expired or cancelled bookings are available again. This is not a ' +
      'reservation: availability is rechecked atomically when a seat is selected. Seat availability is separate ' +
      "from the cabin's bookable seat count (availableSeats in search/details), which is about buying new tickets.",
  })
  @ApiParam({ name: 'id', description: 'Flight ID.' })
  @ApiOkResponse({ type: SeatMapResponseDto })
  @ApiNotFoundResponse({ description: 'Flight not found: malformed, unknown, or not publicly visible (identical in every case).' })
  @ApiServiceUnavailableResponse({ description: 'The database is unavailable.' })
  get(@Param('id') id: string): Promise<SeatMapResponseDto> {
    return this.seats.getSeatMap(id);
  }
}
