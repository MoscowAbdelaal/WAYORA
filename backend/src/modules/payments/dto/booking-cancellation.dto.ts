import { ApiProperty } from '@nestjs/swagger';
import { BookingRefundDto } from './booking-refund.dto';

/** Hotel cancellation accepts no fields. A room id would imply a partial cancel, which is not supported. */
export class CancelHotelReservationDto {}

export class BookingCancellationQuoteDto {
  @ApiProperty({ minimum: 0, maximum: 100 })
  refundPercentage!: number;

  @ApiProperty({
    example: { value: 5000, currency: 'EGP' },
    description: 'Amount in minor units.',
  })
  refundAmount!: { value: number; currency: string };
}

export class BookingCancellationResultDto extends BookingCancellationQuoteDto {
  @ApiProperty()
  bookingId!: string;

  @ApiProperty({ enum: ['Cancelled'] })
  status!: 'Cancelled';

  @ApiProperty({ format: 'date-time' })
  cancelledAt!: string;

  @ApiProperty({ type: BookingRefundDto, nullable: true })
  refund!: BookingRefundDto | null;
}
