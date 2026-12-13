import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BookingRefundDto } from '../../payments/dto/booking-refund.dto';
import { PaymentStatus } from '../../payments/schemas/payment.schema';
import { HotelPoliciesResponseDto } from '../../hotels/dto/hotel-cancellation-policy.dto';
import { HotelReservationStatus } from '../hotel-reservation-status';
import { HotelReservationAmountDto, HotelReservationRoomResponseDto } from './hotel-reservation-response.dto';
import { HotelReviewResponseDto } from './hotel-review.dto';

class ReservationPaymentDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: PaymentStatus })
  status!: PaymentStatus;
}

/** One persisted reservation as returned by the list and detail reads (HTL-20). */
export class HotelReservationDetailDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'K7QM2XWD' })
  bookingReference!: string;

  @ApiProperty({ enum: HotelReservationStatus })
  status!: HotelReservationStatus;

  @ApiProperty()
  hotelId!: string;

  @ApiPropertyOptional({ nullable: true, description: 'Current hotel name. Null when the hotel record no longer exists.' })
  hotelName!: string | null;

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

  @ApiProperty()
  holdExpiresAt!: string;

  @ApiPropertyOptional()
  confirmedAt?: string;

  @ApiPropertyOptional({ type: BookingRefundDto })
  refund?: BookingRefundDto;

  @ApiPropertyOptional({ type: ReservationPaymentDto })
  payment?: ReservationPaymentDto;

  @ApiPropertyOptional({ type: HotelPoliciesResponseDto })
  acceptedPolicies?: HotelPoliciesResponseDto;

  @ApiPropertyOptional({ enum: ['eligible', 'submitted'] })
  reviewStatus?: 'eligible' | 'submitted';

  @ApiPropertyOptional({ type: HotelReviewResponseDto, description: 'The caller’s review for this completed reservation, included only in the owner’s detail response.' })
  review?: HotelReviewResponseDto;

  @ApiProperty()
  createdAt!: string;
}

export class HotelReservationGroupsDto {
  @ApiProperty({ type: [HotelReservationDetailDto] })
  upcoming!: HotelReservationDetailDto[];

  @ApiProperty({ type: [HotelReservationDetailDto] })
  past!: HotelReservationDetailDto[];

  @ApiProperty({ type: [HotelReservationDetailDto] })
  cancelled!: HotelReservationDetailDto[];
}
