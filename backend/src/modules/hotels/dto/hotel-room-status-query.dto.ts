import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsNotEmpty, IsString } from 'class-validator';

export class HotelRoomStatusQueryDto {
  @ApiProperty({ example: '2026-06-01', description: 'Inclusive range start (YYYY-MM-DD).' })
  @IsString()
  @IsNotEmpty()
  @IsDateString({ strict: true })
  startDate!: string;

  @ApiProperty({ example: '2026-06-05', description: 'Exclusive range end (YYYY-MM-DD).' })
  @IsString()
  @IsNotEmpty()
  @IsDateString({ strict: true })
  endDate!: string;
}
