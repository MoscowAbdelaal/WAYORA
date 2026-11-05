import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AirportReferenceService } from './airport-reference.service';
import { AirportListResponseDto } from './dto/airport-response.dto';

/** Public, read-only airport reference endpoint. No create, update, or delete routes exist (FLT-02). */
@ApiTags('Airports')
@Controller('airports')
export class AirportsController {
  constructor(private readonly airports: AirportReferenceService) {}

  @Get()
  @ApiOperation({
    summary: 'List the predefined airports with IANA time zones (FLT-02)',
    description:
      'Returns the read-only airport list seeded from the official Airports.csv dataset, sorted by IATA code. ' +
      'City and country names are resolved from the seeded Cities.csv and Countries.csv records.',
  })
  @ApiOkResponse({ type: AirportListResponseDto, description: 'All predefined airports.' })
  @ApiServiceUnavailableResponse({
    description: 'The database is not configured, or airport reference data is unreadable or has not been seeded.',
  })
  list(): Promise<AirportListResponseDto> {
    return this.airports.listAirports();
  }
}
