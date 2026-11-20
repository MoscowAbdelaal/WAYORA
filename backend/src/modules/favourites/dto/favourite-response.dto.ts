import { ApiProperty } from '@nestjs/swagger';
import { FavouriteItemType } from '../schemas/favourite.schema';

export class FavouriteResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: FavouriteItemType }) itemType!: FavouriteItemType;
  @ApiProperty() itemId!: string;
  @ApiProperty({ description: 'Resolved item details, or null when the referenced item is unavailable.', nullable: true }) item!: Record<string, unknown> | null;
  @ApiProperty() createdAt!: string;
}

export class FavouritesListResponseDto {
  @ApiProperty({ type: [FavouriteResponseDto] }) favourites!: FavouriteResponseDto[];
}
