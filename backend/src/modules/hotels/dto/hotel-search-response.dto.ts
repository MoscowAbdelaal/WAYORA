import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { HotelCityResponseDto, HotelCountryResponseDto, HotelResponseDto } from './hotel-response.dto';
import { HotelSearchOrder, HotelSearchSort } from './search-hotels-query.dto';

export class HotelSearchCriteriaDto {
  @ApiPropertyOptional({ type: HotelCityResponseDto })
  city?: HotelCityResponseDto;

  @ApiPropertyOptional({ type: HotelCountryResponseDto })
  country?: HotelCountryResponseDto;

  @ApiProperty({ example: '2026-12-01' })
  checkIn!: string;

  @ApiProperty({ example: '2026-12-04' })
  checkOut!: string;

  @ApiProperty({ example: 2 })
  guests!: number;

  @ApiProperty({ example: 1, description: 'Applied room count. Omitted requests use 1.' })
  rooms!: number;
}

export class HotelSearchResultDto extends HotelResponseDto {
  @ApiProperty({
    example: 3,
    description: 'Active rooms free for every night of the stay. Reservation holders are not included.',
  })
  availableRoomCount!: number;

  @ApiProperty({ example: 150000, description: 'Cheapest qualifying nightly price in minor currency units.' })
  nightlyPrice!: number;

  @ApiProperty({ type: String, nullable: true, example: 'EGP' })
  currency!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 4.5 })
  averageRating!: number | null;

  @ApiProperty({ example: 12 })
  reviewCount!: number;
}

export class HotelSearchFiltersDto {
  @ApiProperty({ nullable: true, example: 10000, description: 'Null when minPrice was not sent.' })
  minPrice!: number | null;

  @ApiProperty({ nullable: true, example: 25000, description: 'Null when maxPrice was not sent.' })
  maxPrice!: number | null;

  @ApiProperty({ nullable: true, example: 4, description: 'Null when minRating was not sent.' })
  minRating!: number | null;

  @ApiProperty({ enum: HotelSearchSort, nullable: true, description: 'Null keeps the default order: name, then id.' })
  sort!: HotelSearchSort | null;

  @ApiProperty({ enum: HotelSearchOrder, nullable: true, description: 'Null when sort is null. Otherwise asc unless desc was sent.' })
  order!: HotelSearchOrder | null;
}

export class HotelSearchResponseDto {
  @ApiProperty({ type: [HotelSearchResultDto] })
  items!: HotelSearchResultDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;

  @ApiProperty({ type: HotelSearchCriteriaDto })
  criteria!: HotelSearchCriteriaDto;

  @ApiProperty({ type: HotelSearchFiltersDto })
  filters!: HotelSearchFiltersDto;
}
