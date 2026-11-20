import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { HotelReservationStatus } from '../hotel-reservation-status';

export class HotelReservationAmountDto {
  @ApiProperty({ example: 75000, description: 'Server-calculated total in minor units.' })
  value!: number;

  @ApiProperty({ example: 'EGP' })
  currency!: string;
}

export class HotelReservationRoomResponseDto {
  @ApiProperty()
  roomId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  type!: string;

  @ApiProperty()
  beds!: number;

  @ApiProperty()
  maxOccupancy!: number;

  @ApiProperty()
  adults!: number;

  @ApiProperty({ type: [Number] })
  children!: number[];

  @ApiProperty()
  pricePerNight!: number;

  @ApiProperty()
  currency!: string;

  @ApiProperty()
  totalStayPrice!: number;
}

export class HotelReservationResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'K7QM2XWD' })
  bookingReference!: string;

  @ApiProperty({ enum: HotelReservationStatus, example: HotelReservationStatus.PendingPayment })
  status!: HotelReservationStatus;

  @ApiProperty()
  hotelId!: string;

  @ApiProperty({ example: { city_id: 'cairo', name: 'Cairo' } })
  city!: { city_id: string; name: string };

  @ApiProperty({ example: { code: 'EG', name: 'Egypt' } })
  country!: { code: string; name: string };

  @ApiProperty()
  checkIn!: string;

  @ApiProperty()
  checkOut!: string;

  @ApiProperty()
  nights!: number;

  @ApiProperty({ type: [HotelReservationRoomResponseDto] })
  rooms!: HotelReservationRoomResponseDto[];

  @ApiProperty({ type: HotelReservationAmountDto })
  totalAmount!: HotelReservationAmountDto;

  @ApiProperty({ description: 'UTC instant when the unpaid hold stops claiming the rooms.' })
  holdExpiresAt!: string;

  @ApiPropertyOptional({ description: 'UTC instant when a verified payment confirmed the reservation.' })
  confirmedAt?: string;
}
