import { ApiProperty } from '@nestjs/swagger';

export class HotelRoomAvailabilityPeriodResponseDto {
  @ApiProperty({ example: '2026-06-01' })
  startDate!: string;

  @ApiProperty({ example: '2026-09-01' })
  endDate!: string;
}

export class HotelRoomAvailabilityResponseDto {
  @ApiProperty()
  roomId!: string;

  @ApiProperty({ type: [HotelRoomAvailabilityPeriodResponseDto] })
  periods!: HotelRoomAvailabilityPeriodResponseDto[];

  @ApiProperty({ type: [HotelRoomAvailabilityPeriodResponseDto] })
  blockedPeriods!: HotelRoomAvailabilityPeriodResponseDto[];
}
