import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';
import { HOTEL_CLOCK_TIME, hotelClockTimeMessage } from './hotel-fields';

/** Stored standard times. Null until the assigned moderator saves them (HTL-09). */
export class HotelStandardTimesDto {
  @ApiProperty({ example: '15:00', nullable: true, type: String })
  checkInTime!: string | null;

  @ApiProperty({ example: '11:00', nullable: true, type: String })
  checkOutTime!: string | null;
}

/** Replacement body for PUT /api/hotels/:id/policies. Cancellation tiers stay with HTL-10. */
export class SetHotelStandardTimesDto {
  @ApiProperty({ example: '15:00', description: 'Standard check-in time, local HH:mm.' })
  @IsString()
  @Matches(HOTEL_CLOCK_TIME, { message: hotelClockTimeMessage('checkInTime') })
  checkInTime!: string;

  @ApiProperty({ example: '11:00', description: 'Standard check-out time, local HH:mm. It may be earlier than check-in.' })
  @IsString()
  @Matches(HOTEL_CLOCK_TIME, { message: hotelClockTimeMessage('checkOutTime') })
  checkOutTime!: string;
}
