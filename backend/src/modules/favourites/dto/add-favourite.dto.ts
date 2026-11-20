import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsMongoId } from 'class-validator';
import { FavouriteItemType } from '../schemas/favourite.schema';
export class AddFavouriteDto {
  @ApiProperty({ enum: FavouriteItemType, example: FavouriteItemType.Hotel }) @IsEnum(FavouriteItemType) itemType!: FavouriteItemType;
  @ApiProperty({ example: '6712f8a64ed426807929a123' }) @IsMongoId() itemId!: string;
}
