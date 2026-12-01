import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, ValidateNested } from 'class-validator';
import { CreateHotelRoomAvailabilityDto } from './create-hotel-room-availability.dto';

export class UpdateHotelRoomAvailabilityDto {
  @ApiProperty({ type: [CreateHotelRoomAvailabilityDto], description: 'Complete replacement set; periods use [startDate, endDate).' })
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => CreateHotelRoomAvailabilityDto)
  periods!: CreateHotelRoomAvailabilityDto[];
}
