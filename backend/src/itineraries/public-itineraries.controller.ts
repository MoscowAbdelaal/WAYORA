import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListItinerariesQueryDto } from './dto/list-itineraries-query.dto';
import { PublicItineraryDto, PublicItineraryListDto } from './dto/public-itinerary.dto';
import { ItinerariesService } from './itineraries.service';

@ApiTags('Public itineraries')
@Controller('itineraries/public')
export class PublicItinerariesController {
  constructor(private readonly itineraries: ItinerariesService) {}

  @Get('search')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Browse currently Public itineraries (ITN-20)', description: 'No authentication required. Private, deleted, and deactivated-author records are excluded. Advanced search filters belong to ITN-21.' })
  @ApiOkResponse({ type: PublicItineraryListDto })
  search(@Query() query: ListItinerariesQueryDto) {
    return this.itineraries.searchPublic(query);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'View a currently Public itinerary without editing rights' })
  @ApiOkResponse({ type: PublicItineraryDto })
  @ApiNotFoundResponse({ description: 'Missing, Private, deleted, or unavailable author.' })
  detail(@Param('id') id: string) {
    return this.itineraries.publicDetail(id);
  }
}
