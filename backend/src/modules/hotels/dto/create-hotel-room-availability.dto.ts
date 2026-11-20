import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsNotEmpty, IsString } from 'class-validator';

export class CreateHotelRoomAvailabilityDto {
  @ApiProperty({ example: '2026-06-01', description: 'Inclusive start date (YYYY-MM-DD).' })
  @IsString()
  @IsNotEmpty()
  @IsDateString({ strict: true })
  startDate!: string;

  @ApiProperty({ example: '2026-09-01', description: 'Exclusive end date (YYYY-MM-DD).' })
  @IsString()
  @IsNotEmpty()
  @IsDateString({ strict: true })
  endDate!: string;
}
