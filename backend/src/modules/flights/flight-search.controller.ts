import { Controller, Get, Header, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { FlightSearchResponseDto } from './dto/flight-search-response.dto';
import { SearchFlightsQueryDto } from './dto/search-flights-query.dto';
import { FlightSearchService } from './flight-search.service';

/**
 * Public flight search (FLT-11). Kept in its own controller and registered before FlightsController so the
 * static `search` path is never captured by a `GET /flights/:id` route (FLT-17).
 */
@ApiTags('Flights')
@Controller('flights')
export class FlightSearchController {
  constructor(private readonly search: FlightSearchService) {}

  @Get('search')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Search one-way flights by route, local departure date and passengers (FLT-11, public)',
    description:
      'No authentication required; guests and registered users get the same results. Airports are seeded iata_code ' +
      'values (GET /api/airports) and must differ. departureDate is a calendar date (YYYY-MM-DD) interpreted in the ' +
      "departure airport's IANA time zone: the start and end of that local day are converted to UTC and flights are " +
      'matched by their UTC departure time. Dates before today at the departure airport are rejected; flights that ' +
      'have already departed are excluded.\n\n' +
      'Only effectively Scheduled flights of active airlines are returned (FLT-30): Cancelled and Departed flights, and ' +
      'Scheduled flights whose departure time has been reached, are excluded. Per cabin, available seats = total seats - booked ' +
      'seats - active (unexpired) held seats. A flight is returned when at least one cabin can seat all passengers, ' +
      'and only those cabins are listed. Prices are in minor units of the platform currency (PAY-04). Results are ' +
      'sorted by departure time and paginated (GEN-05); no matches return 200 with an empty items list.\n\n' +
      'To book, pass the chosen flightId and cabinId to the seat-hold step (FLT-22). Search results are NOT a ' +
      'reservation guarantee: availability can change after the search and is revalidated atomically, together with ' +
      'the flight status, by reserveSeats() and confirmHeldSeats().',
  })
  @ApiOkResponse({ type: FlightSearchResponseDto, description: 'Matching flights (possibly none).' })
  @ApiBadRequestResponse({
    description:
      'Field-level validation errors: missing or malformed airport codes, airports not in the predefined list, ' +
      'identical airports, a malformed or non-existent date, a date before today at the departure airport, a ' +
      'passenger count that is not a whole number >= 1, invalid page/limit, or an unknown query parameter.',
  })
  @ApiServiceUnavailableResponse({
    description: 'The database, airport reference data, or platform currency is unavailable or misconfigured.',
  })
  find(@Query() query: SearchFlightsQueryDto): Promise<FlightSearchResponseDto> {
    return this.search.search(query);
  }
}
