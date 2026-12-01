import { Controller, Get, Header, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiExtraModels,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { OneWaySearchResponseDto, RoundTripSearchResponseDto } from './dto/flight-search-response.dto';
import { SearchFlightsQueryDto } from './dto/search-flights-query.dto';
import { FlightSearchService } from './flight-search.service';

/**
 * Public flight search: one-way (FLT-11), round-trip (FLT-12), price filter and sorting (FLT-15). Kept in its own controller and registered
 * before FlightsController so the static `search` path is never captured by a `GET /flights/:id` route (FLT-17).
 */
@ApiTags('Flights')
@ApiExtraModels(OneWaySearchResponseDto, RoundTripSearchResponseDto)
@Controller('flights')
export class FlightSearchController {
  constructor(private readonly search: FlightSearchService) {}

  @Get('search')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Search one-way (FLT-11) or round-trip (FLT-12) flights, with optional price filter and sort (FLT-15) (public)',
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
      'sorted by departure time (then flight ID) and paginated (GEN-05); no matches return 200 with an empty items ' +
      'list in the same shape. The one-way response is { items, total, page, limit, totalPages, criteria, filters }, ' +
      'echoing the applied search criteria and filters.\n\n' +
      '**Price filter and sorting (FLT-15):** optional minPrice and maxPrice are inclusive fares per passenger, as ' +
      'whole numbers in minor units of the platform currency (PAY-04; e.g. 450.50 is sent as 45050; no currency ' +
      'parameter and no conversion). Each cabin that can seat every passenger is kept only if its fare is within ' +
      '[minPrice, maxPrice]; a flight is returned if at least one cabin remains, and only those cabins are listed. ' +
      'minPrice may equal maxPrice but not exceed it. sort=price orders by the lowest listed cabin fare; ' +
      'sort=duration orders by arrivalTime - departureTime in UTC; sort=departureTime orders by the UTC departure ' +
      'instant (with order=desc for latest first). order=asc (default) or desc applies to the sort ' +
      'field and requires sort. Ties are always broken by earlier departureTime, then flight ID. Filtering and ' +
      'sorting run in the database before pagination and never change the search criteria or the eligibility ' +
      'rules above. For a round trip they apply to the outbound and return segments independently, before pairing.\n\n' +
      '**Cabin-class filter (FLT-12(c)):** optional cabinType (Economy, Premium Economy, Business or First) lists only ' +
      'that cabin; flights without it (with enough seats and inside any price range) are left out. On a round trip it ' +
      'applies to both segments, before pairing. It is echoed as filters.cabinType (null when omitted).\n\n' +
      '**Round trip (FLT-12):** tripType=round-trip with returnDate. The outbound segment is departureAirport -> ' +
      'arrivalAirport on departureDate; the return segment is arrivalAirport -> departureAirport on returnDate, ' +
      "interpreted in the arrival (destination) airport's time zone. returnDate may equal departureDate but not be " +
      'earlier. Both segments follow every rule above with the same passenger count. Pairing rule: a return option ' +
      'is compatible with an outbound option only if it departs (UTC) after the outbound arrives; only options with ' +
      'at least one compatible partner are listed, and if either segment has none, both lists are empty. The ' +
      'response is { tripType, criteria, filters, compatibility, outbound, return }, where outbound (page/limit) and return ' +
      '(returnPage/returnLimit) are each a page { items, total, page, limit, totalPages }. One-way requests (default) ' +
      'reject returnDate/returnPage/returnLimit.\n\n' +
      'To book, pass the chosen flightId and cabinId (one-way) or the outbound and return flightId/cabinId together ' +
      '(round trip: ONE booking with two segments, one payment and one booking reference; cancelled only as a whole, ' +
      "with the refund tier of the outbound segment; see docs/api/round-trip-booking-contract.md). Search results are " +
      'NOT a reservation guarantee: availability can change after the search and is revalidated atomically, together ' +
      'with the flight status, by reserveSeats() and confirmHeldSeats() (FLT-22/23) for every segment.',
  })
  @ApiOkResponse({
    description:
      'One-way: a page of matching flights (possibly empty). Round trip: the associated outbound and return pages ' +
      '(both empty when no complete round trip is available).',
    schema: { oneOf: [{ $ref: getSchemaPath(OneWaySearchResponseDto) }, { $ref: getSchemaPath(RoundTripSearchResponseDto) }] },
  })
  @ApiBadRequestResponse({
    description:
      'Field-level validation errors: missing or malformed airport codes, airports not in the predefined list, ' +
      'identical airports, a malformed or non-existent date, a date before today at the relevant airport, a ' +
      'passenger count that is not a whole number >= 1, invalid page/limit/returnPage/returnLimit, an unknown ' +
      'query parameter, an unknown tripType, a round trip without returnDate, a returnDate earlier than ' +
      'departureDate, returnDate/returnPage/returnLimit on a one-way search, a minPrice or maxPrice that is not a ' +
      'whole number >= 0, minPrice greater than maxPrice, a sort other than price/duration/departureTime, an order other than ' +
      'asc/desc, or order without sort.',
  })
  @ApiServiceUnavailableResponse({
    description: 'The database, airport reference data, or platform currency is unavailable or misconfigured.',
  })
  find(@Query() query: SearchFlightsQueryDto): Promise<OneWaySearchResponseDto | RoundTripSearchResponseDto> {
    return this.search.find(query);
  }
}
