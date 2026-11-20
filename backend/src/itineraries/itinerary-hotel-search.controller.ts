import { Controller, Get, Header, Param, Query, Req } from '@nestjs/common';
import { ApiBadRequestResponse, ApiCookieAuth, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../modules/auth/access-token.guard';
import { Authorize } from '../modules/authorization/authorize.decorator';
import { HotelSearchResponseDto } from '../modules/hotels/dto/hotel-search-response.dto';
import { ItineraryHotelSearchQueryDto } from './dto/itinerary-hotel-search-query.dto';
import { ItineraryHotelSearchService } from './itinerary-hotel-search.service';

@ApiTags('Itinerary hotels')
@ApiCookieAuth('accessCookie')
@Controller('itineraries/:id/hotels')
export class ItineraryHotelSearchController {
  constructor(private readonly search: ItineraryHotelSearchService) {}

  @Get() @Authorize()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Search hotels for an accessible itinerary city group (ITN-25)',
    description: 'Choose groupStartDayId from cityGroups[].dayIds[0]. Owned Private or available Public itineraries only. Derives checkIn from the first group day and exclusive checkOut one UTC calendar day after the last. Reuses HTL-11 hotel search unchanged, including past-date, room capacity, blocked dates, reservation/hold and pagination rules. No city/date overrides. Rooms defaults to 1. Results are availability only, not a reservation.' })
  @ApiOkResponse({ type: HotelSearchResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid counts/pagination/selector format, past derived check-in or invalid canonical city/country reference.' })
  @ApiNotFoundResponse({ description: 'Itinerary inaccessible/missing or selector is not the first day of a current group.' })
  @ApiUnauthorizedResponse({ description: 'Authentication required.' })
  @ApiServiceUnavailableResponse({ description: 'Database or canonical reference data unavailable/inconsistent.' })
  find(@Param('id') id: string, @Query() query: ItineraryHotelSearchQueryDto, @Req() request: AuthenticatedRequest) {
    return this.search.search(id, request.authUser, query);
  }
}
