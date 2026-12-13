import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { ReferenceDataService } from './reference-data.service';
import { ReferenceDataResponseDto } from './reference-data-response.dto';

@ApiTags('Reference data')
@Controller('reference-data')
export class ReferenceDataController {
  constructor(private readonly referenceData: ReferenceDataService) {}

  @Get()
  @ApiOperation({
    summary: 'List canonical countries, cities, and attractions',
    description: 'Public read-only reference catalog used by destination, currency, and attraction pickers. Data comes from the seeded Countries.csv, Cities.csv, and Attractions.csv records.',
  })
  @ApiOkResponse({ type: ReferenceDataResponseDto, description: 'Canonical reference catalog, sorted by display name.' })
  @ApiServiceUnavailableResponse({ description: 'Reference database is unavailable or has not been seeded.' })
  list() {
    return this.referenceData.list();
  }
}
