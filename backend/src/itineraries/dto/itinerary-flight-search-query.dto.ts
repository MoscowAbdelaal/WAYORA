import { IntersectionType, OmitType, PartialType, PickType } from '@nestjs/swagger';
import { SearchFlightsQueryDto } from '../../modules/flights/dto/search-flights-query.dto';

/** Reuse flight-search validation; only the destination is server-selected and departureDate becomes optional. */
export class ItineraryFlightSearchQueryDto extends IntersectionType(
  OmitType(SearchFlightsQueryDto, ['arrivalAirport', 'departureDate'] as const),
  PartialType(PickType(SearchFlightsQueryDto, ['departureDate'] as const), { skipNullProperties: false }),
) {}
