import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { HotelSearchResponseDto } from './dto/hotel-search-response.dto';
import { SearchHotelsQueryDto } from './dto/search-hotels-query.dto';
import { HotelSearchService } from './hotel-search.service';

/**
 * Registered before HotelsController so `GET /hotels/search` is not captured by `GET /hotels/:id`.
 */
@ApiTags('Hotels')
@Controller('hotels')
export class HotelSearchController {
  constructor(private readonly search: HotelSearchService) {}

  @Get('search')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Search active hotels by location, stay, guests, and rooms (HTL-11, public)',
    description:
      'No authentication required; guests and registered users get the same results. Provide a canonical ' +
      'Cities.csv city_id, a Countries.csv country code, or both when the city belongs to that country. ' +
      'Unknown locations are rejected. checkIn and checkOut are calendar dates. checkIn cannot be before today ' +
      'in UTC, because a hotel has no time zone, and checkOut must be after checkIn. guests is a whole number ' +
      'of at least 1. rooms defaults to 1.\n\n' +
      'A hotel is returned only when it is Active and has enough Active rooms free for every night of the stay. ' +
      'The requested number of those rooms, choosing the highest occupancies, must fit the guests. Rooms are ' +
      'excluded when they are deactivated, blocked on any night, or reported by the reservation guard as a ' +
      'Confirmed reservation or an unexpired Pending Payment hold. Results contain the public hotel profile and ' +
      'a room count. They do not include guest, user, or reservation records, and they are not a hold.',
  })
  @ApiOkResponse({
    type: HotelSearchResponseDto,
    description: 'Matching hotels, or an empty items array when none meet the criteria.',
  })
  @ApiBadRequestResponse({
    description:
      'Missing location, a city or country that is not in the seeded reference data, a country that does not match ' +
      'the city, an invalid or reversed stay, a check-in before today, or a guest or room count below 1.',
  })
  @ApiServiceUnavailableResponse({ description: 'The database or reference data is unavailable.' })
  find(@Query() query: SearchHotelsQueryDto): Promise<HotelSearchResponseDto> {
    return this.search.search(query);
  }
}
