import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { HotelCityResponseDto, HotelCountryResponseDto, HotelResponseDto } from './hotel-response.dto';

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
}
