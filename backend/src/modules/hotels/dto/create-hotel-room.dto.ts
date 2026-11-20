import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsNumber, IsString, Max, Min } from 'class-validator';

export class CreateHotelRoomDto {
  @ApiProperty({ example: '301', description: 'Room number or name, unique within this hotel.' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'Deluxe King' })
  @IsString()
  @IsNotEmpty()
  type!: string;

  @ApiProperty({ example: 2, minimum: 1 })
  @IsNumber()
  @IsInt()
  @Min(1)
  @Max(50)
  beds!: number;

  @ApiProperty({ example: 3, minimum: 1 })
  @IsNumber()
  @IsInt()
  @Min(1)
  @Max(100)
  maxOccupancy!: number;

  @ApiProperty({ example: 125000, description: 'Nightly price in minor units of the platform currency.' })
  @IsNumber()
  @IsInt()
  @Min(1)
  pricePerNight!: number;
}
