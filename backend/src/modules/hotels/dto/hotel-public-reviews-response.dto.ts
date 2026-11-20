import { ApiProperty } from '@nestjs/swagger';
import { HotelReviewItemResponseDto } from './hotel-details-response.dto';

export class HotelPublicReviewsResponseDto {
  @ApiProperty({ nullable: true, example: 4.5, description: 'Null when the hotel has no ratings.' })
  averageRating!: number | null;

  @ApiProperty({ example: 2, description: 'Number of ratings stored for the hotel.' })
  reviewCount!: number;

  @ApiProperty({ type: [HotelReviewItemResponseDto] })
  items!: HotelReviewItemResponseDto[];

  @ApiProperty({ example: 2 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}
