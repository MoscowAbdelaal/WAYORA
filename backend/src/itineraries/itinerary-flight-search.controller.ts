import { Controller, Get, Header, Param, Query, Req } from '@nestjs/common';
import { ApiBadRequestResponse, ApiCookieAuth, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../modules/auth/access-token.guard';
import { Authorize } from '../modules/authorization/authorize.decorator';
import { ItineraryFlightSearchQueryDto } from './dto/itinerary-flight-search-query.dto';
import { ItineraryFlightSearchResponseDto } from './dto/itinerary-flight-search-response.dto';
import { ItineraryFlightSearchService } from './itinerary-flight-search.service';

@ApiTags('Itinerary flights')
@ApiCookieAuth('accessCookie')
@Controller('itineraries/:id/flights')
export class ItineraryFlightSearchController {
  constructor(private readonly search: ItineraryFlightSearchService) {}
  @Get() @Authorize()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Search flights to the first itinerary city (ITN-26)',
    description: 'Authenticated owner or available Public reader. Supply departureAirport and passengers. Destination airports are selected only by canonical first-day city_id. Defaults departureDate to startDate and round-trip returnDate to the last day date (not the following day). Optional date overrides and shared flight refinements are accepted. Each destination gets its own unchanged FLT-11/FLT-12 result and pagination; returns an explicit unsupported-destination response when no distinct airport exists. Does not reserve seats.' })
  @ApiOkResponse({ type: ItineraryFlightSearchResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid origin, dates, passengers/refinements or an itinerary without days.' })
  @ApiNotFoundResponse({ description: 'Missing or inaccessible itinerary.' })
  @ApiUnauthorizedResponse({ description: 'Authentication required.' })
  @ApiServiceUnavailableResponse({ description: 'Reference/persistence/currency data or airport time zones unavailable/inconsistent.' })
  find(@Param('id') id: string, @Query() query: ItineraryFlightSearchQueryDto, @Req() request: AuthenticatedRequest) {
    return this.search.search(id, request.authUser, query);
  }
}
