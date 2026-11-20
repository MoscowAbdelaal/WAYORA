import { ApiProperty } from '@nestjs/swagger';

export class HotelRoomResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() hotelId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() type!: string;
  @ApiProperty() beds!: number;
  @ApiProperty() maxOccupancy!: number;
  @ApiProperty({ description: 'Nightly price in minor units.' }) pricePerNight!: number;
  @ApiProperty({ example: 'EGP' }) currency!: string;
}
