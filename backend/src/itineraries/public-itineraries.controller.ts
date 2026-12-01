import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SearchPublicItinerariesQueryDto } from './dto/search-public-itineraries-query.dto';
import { PublicItineraryDetailDto, PublicItineraryListDto } from './dto/public-itinerary.dto';
import { ItinerariesService } from './itineraries.service';

@ApiTags('Public itineraries')
@Controller('itineraries/public')
export class PublicItinerariesController {
  constructor(private readonly itineraries: ItinerariesService) {}

  @Get('search')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Search Public itineraries (ITN-21)', description: 'Guest access. Literal keyword matches titles and canonical country/city names; country and cityId filters use canonical identifiers. Inclusive minDuration/maxDuration, combined with AND. Private, deleted and deactivated-author records are excluded. No matches return 200 with items: [], total: 0, and totalPages: 0.' })
  @ApiOkResponse({ type: PublicItineraryListDto, description: 'A paginated public itinerary page; no matches return an empty items array with the same pagination fields.' })
  @ApiBadRequestResponse({ description: 'Invalid pagination/duration bounds or unknown canonical country/city identifier.' })
  search(@Query() query: SearchPublicItinerariesQueryDto) {
    return this.itineraries.searchPublic(query);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'View a currently Public itinerary without editing rights' })
  @ApiOkResponse({ type: PublicItineraryDetailDto })
  @ApiNotFoundResponse({ description: 'Missing, Private, deleted, or unavailable author.' })
  detail(@Param('id') id: string) {
    return this.itineraries.publicDetail(id);
  }
}
