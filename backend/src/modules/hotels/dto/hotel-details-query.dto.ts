import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches } from 'class-validator';

/** Optional stay dates for room availability. Both must be sent together. */
export class HotelDetailsQueryDto {
  @ApiPropertyOptional({ example: '2026-12-01', description: 'Stay start, YYYY-MM-DD.' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'checkIn must be a calendar date (YYYY-MM-DD)' })
  checkIn?: string;

  @ApiPropertyOptional({ example: '2026-12-05', description: 'Stay end, YYYY-MM-DD. Must be after checkIn.' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'checkOut must be a calendar date (YYYY-MM-DD)' })
  checkOut?: string;
}
