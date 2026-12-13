import { ApiProperty } from '@nestjs/swagger';
import { HotelReservationStatus } from '../hotel-reservation-status';

export class HotelModeratorReservationRoomDto {
  @ApiProperty()
  roomId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ description: 'Number of adults assigned to this room.' })
  adults!: number;

  @ApiProperty({ type: [Number], description: 'Age in whole years, 0 through 17, for each child assigned to this room.' })
  children!: number[];
}

export class HotelModeratorReservationDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  bookingReference!: string;

  @ApiProperty({ description: 'Display name of the account that made the reservation.', nullable: true })
  guestName!: string | null;

  @ApiProperty({ enum: HotelReservationStatus })
  status!: HotelReservationStatus;

  @ApiProperty()
  checkIn!: string;

  @ApiProperty()
  checkOut!: string;

  @ApiProperty({ type: [HotelModeratorReservationRoomDto] })
  rooms!: HotelModeratorReservationRoomDto[];
}

export class HotelModeratorReservationListDto {
  @ApiProperty({ type: [HotelModeratorReservationDto] })
  items!: HotelModeratorReservationDto[];
}
