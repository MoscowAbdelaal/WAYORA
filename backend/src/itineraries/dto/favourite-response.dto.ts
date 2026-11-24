import { ApiProperty } from '@nestjs/swagger';
import { PublicItineraryDetailDto } from './public-itinerary.dto';
import { HotelResponseDto } from '../../modules/hotels/dto/hotel-response.dto';

export class FavouriteItemDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['hotel', 'itinerary'] }) type!: 'hotel' | 'itinerary';
  @ApiProperty() itemId!: string;
  @ApiProperty({ type: String, format: 'date-time' }) savedAt!: string;
  @ApiProperty({
    oneOf: [
      { $ref: '#/components/schemas/HotelResponseDto' },
      { $ref: '#/components/schemas/PublicItineraryDetailDto' },
    ],
  })
  item!: HotelResponseDto | PublicItineraryDetailDto;
}

export type FavouriteItemMetadataDto = Omit<FavouriteItemDto, 'item'>;

export class FavouriteListResponseDto {
  @ApiProperty({ type: [FavouriteItemDto] }) items!: FavouriteItemDto[];
}

export class FavouriteRemovalResponseDto {
  @ApiProperty({ example: true }) removed!: true;
}
