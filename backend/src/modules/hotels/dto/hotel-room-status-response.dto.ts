import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum HotelRoomStatus {
  Available = 'Available',
  Booked = 'Booked',
  Blocked = 'Blocked',
}

export class HotelRoomStatusResponseDto {
  @ApiProperty()
  roomId!: string;

  @ApiProperty()
  roomName!: string;

  @ApiProperty({ enum: HotelRoomStatus })
  status!: HotelRoomStatus;

  @ApiPropertyOptional({ description: 'Present only when a booking integration reports a reservation.' })
  reservationReference?: string;
}

export class HotelRoomStatusListResponseDto {
  @ApiProperty()
  hotelId!: string;

  @ApiProperty()
  startDate!: string;

  @ApiProperty()
  endDate!: string;

  @ApiProperty({ type: [HotelRoomStatusResponseDto] })
  rooms!: HotelRoomStatusResponseDto[];
}
