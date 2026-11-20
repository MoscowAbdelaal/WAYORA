import { ApiProperty, PickType } from '@nestjs/swagger';
import { IsMongoId } from 'class-validator';
import { SearchHotelsQueryDto } from '../../modules/hotels/dto/search-hotels-query.dto';

/** Location and stay dates are derived from the itinerary, never accepted as overrides. */
export class ItineraryHotelSearchQueryDto extends PickType(SearchHotelsQueryDto, ['guests', 'rooms', 'page', 'limit'] as const) {
  @ApiProperty({ type: String, description: 'The first dayIds entry of a current cityGroups item. A day inside a group is not a group selector.' })
  @IsMongoId()
  groupStartDayId!: string;
}
