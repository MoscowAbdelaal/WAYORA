import { ApiExtraModels, ApiProperty, getSchemaPath } from '@nestjs/swagger';
import { OneWaySearchResponseDto, RoundTripSearchResponseDto } from '../../modules/flights/dto/flight-search-response.dto';
import { TripType } from '../../modules/flights/round-trip';

class FlightDestinationCityDto {
  @ApiProperty() city_id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() country_code!: string;
}

@ApiExtraModels(OneWaySearchResponseDto, RoundTripSearchResponseDto)
class ItineraryAirportSearchDto {
  @ApiProperty() arrivalAirport!: string;
  @ApiProperty({ oneOf: [{ $ref: getSchemaPath(OneWaySearchResponseDto) }, { $ref: getSchemaPath(RoundTripSearchResponseDto) }],
    description: 'Unchanged shared flight-search result; pagination/filtering and round-trip compatibility are per destination airport.' })
  search!: OneWaySearchResponseDto | RoundTripSearchResponseDto;
}

export class ItineraryFlightSearchResponseDto {
  @ApiProperty() itineraryId!: string;
  @ApiProperty({ type: FlightDestinationCityDto }) destinationCity!: FlightDestinationCityDto;
  @ApiProperty() departureAirport!: string;
  @ApiProperty({ enum: TripType }) tripType!: TripType;
  @ApiProperty({ format: 'date' }) departureDate!: string;
  @ApiProperty({ type: String, format: 'date', nullable: true }) returnDate!: string | null;
  @ApiProperty({ type: [String], description: 'All seeded IATA codes whose city_id equals the first itinerary day city_id.' }) destinationAirports!: string[];
  @ApiProperty({ enum: ['searched', 'unsupported-destination'] }) status!: 'searched' | 'unsupported-destination';
  @ApiProperty({ type: String, nullable: true, enum: ['no-airports-for-city', 'no-distinct-destination-airport'] }) reason!: string | null;
  @ApiProperty({ type: [ItineraryAirportSearchDto] }) results!: ItineraryAirportSearchDto[];
}
