import { ApiProperty } from '@nestjs/swagger';

export class HotelPhotoResponseDto {
  @ApiProperty({ description: 'GEN-08 media asset ID.' })
  assetId!: string;

  @ApiProperty({ example: 'http://localhost:4000/api/media/files/0193e35c-2a4a-7c10-8f8d-402f7731491a.png' })
  url!: string;
}

export class HotelCityResponseDto {
  @ApiProperty({ example: 'cairo' })
  city_id!: string;

  @ApiProperty({ example: 'Cairo' })
  name!: string;
}

export class HotelCountryResponseDto {
  @ApiProperty({ example: 'EG' })
  code!: string;

  @ApiProperty({ example: 'Egypt' })
  name!: string;
}

export class HotelResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Nile View Hotel' })
  name!: string;

  @ApiProperty({ example: '12 Corniche El Nil' })
  address!: string;

  @ApiProperty({ type: HotelCityResponseDto })
  city!: HotelCityResponseDto;

  @ApiProperty({ type: HotelCountryResponseDto })
  country!: HotelCountryResponseDto;

  @ApiProperty()
  description!: string;

  @ApiProperty({ type: [HotelPhotoResponseDto] })
  photos!: HotelPhotoResponseDto[];

  @ApiProperty({ example: 4, minimum: 1, maximum: 5 })
  starClassification!: number;

  @ApiProperty({ example: ['Wi-Fi', 'Pool'] })
  amenities!: string[];
}
