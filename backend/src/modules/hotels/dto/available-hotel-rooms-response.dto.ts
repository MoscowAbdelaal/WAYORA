import { ApiProperty } from '@nestjs/swagger';
import { HotelCityResponseDto, HotelCountryResponseDto } from './hotel-response.dto';

export class AvailableStayRoomDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: '201', description: 'Room number or name. Location is not repeated on the room.' })
  name!: string;

  @ApiProperty({ example: 'Double' })
  type!: string;

  @ApiProperty({ example: 1 })
  beds!: number;

  @ApiProperty({ example: 2 })
  maxOccupancy!: number;

  @ApiProperty({ example: 10000, description: 'Current nightly price in minor units of the room currency.' })
  pricePerNight!: number;

  @ApiProperty({ example: 'EGP' })
  currency!: string;

  @ApiProperty({ example: 30000, description: 'pricePerNight multiplied by the number of nights. Check-out is not a night.' })
  totalStayPrice!: number;
}

export class AvailableHotelRoomsResponseDto {
  @ApiProperty()
  hotelId!: string;

  @ApiProperty({ type: HotelCityResponseDto })
  city!: HotelCityResponseDto;

  @ApiProperty({ type: HotelCountryResponseDto })
  country!: HotelCountryResponseDto;

  @ApiProperty({ example: '2026-12-01' })
  checkIn!: string;

  @ApiProperty({ example: '2026-12-04' })
  checkOut!: string;

  @ApiProperty({ example: 3, description: 'Nights in the half-open stay.' })
  nights!: number;

  @ApiProperty({ type: [AvailableStayRoomDto] })
  rooms!: AvailableStayRoomDto[];
}
