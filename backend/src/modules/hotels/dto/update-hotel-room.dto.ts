import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsPositive } from 'class-validator';

export class UpdateHotelRoomDto {
  @ApiPropertyOptional({ example: 3, minimum: 1 })
  @IsOptional()
  @IsInt()
  @IsPositive()
  beds?: number;

  @ApiPropertyOptional({ example: 4, minimum: 1 })
  @IsOptional()
  @IsInt()
  @IsPositive()
  maxOccupancy?: number;

  @ApiPropertyOptional({ example: 150000, minimum: 1, description: 'Minor units in the platform currency.' })
  @IsOptional()
  @IsInt()
  @IsPositive()
  pricePerNight?: number;
}
