import { Controller, Get, Header, Param } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { FlightDetailsResponseDto } from './dto/flight-details-response.dto';
import { FlightDetailsService } from './flight-details.service';

/**
 * Public flight details (FLT-17). Registered after FlightSearchController so `GET /flights/search` is matched
 * first and never treated as a flight ID.
 */
@ApiTags('Flights')
@Controller('flights')
export class FlightDetailsController {
  constructor(private readonly details: FlightDetailsService) {}

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'View a flight before booking: airports, local times, duration, cabins and cancellation policy (FLT-17, public)',
    description:
      'No authentication required; guests and registered users get the same response.\n\n' +
      '**Visibility:** only flights that public search could list are returned: effectively Scheduled (not ' +
      'Cancelled, not Departed, departure time not yet reached, FLT-30) and operated by an active airline. Every ' +
      'other flight, an unknown ID and a malformed ID all return the same 404, so hidden flights are not revealed.\n\n' +
      '**Airports and times:** airport, city and country names come from the seeded Airports.csv, Cities.csv and ' +
      'Countries.csv records. Each time is given in UTC (`time`) and in that airport\'s local time (`localTime`, ' +
      'YYYY-MM-DDTHH:mm), converted with the airport\'s seeded IANA `timeZone`, with the `utcOffset` in effect at ' +
      'that instant (daylight saving time included). `durationMinutes` = arrival time - departure time in UTC.\n\n' +
      '**Cabins:** every configured cabin, in category order. availableSeats = total seats - booked seats - active ' +
      '(unexpired) held seats, the same calculation as search and reserveSeats(); cabins with 0 seats are listed ' +
      'with soldOut: true. Prices are in minor units of the platform currency (PAY-04). freeBaggageAllowance is ' +
      'the number of free checked bags per passenger and maxBaggageWeightKg the limit per bag.\n\n' +
      '**Cancellation policy:** the airline\'s current FLT-09 tiers. A tier { daysBeforeDeparture: N, ' +
      'refundPercentage: P } means cancelling N or more calendar days before departure refunds P%.\n\n' +
      'Only aggregate seat counts are returned, never bookings or passengers. Details are not a reservation ' +
      'guarantee: availability is revalidated by reserveSeats() when booking (FLT-22).',
  })
  @ApiParam({ name: 'id', description: 'Flight ID (from search results).' })
  @ApiOkResponse({ type: FlightDetailsResponseDto, description: 'The publicly visible flight.' })
  @ApiNotFoundResponse({
    description:
      'Flight not found: the ID is malformed or unknown, or the flight is not publicly visible (Cancelled, ' +
      'Departed, departure time reached, or its airline is deactivated). The response is identical in every case.',
  })
  @ApiServiceUnavailableResponse({
    description: 'The database, airport reference data, or platform currency is unavailable or inconsistent.',
  })
  get(@Param('id') id: string): Promise<FlightDetailsResponseDto> {
    return this.details.getPublicFlight(id);
  }
}
