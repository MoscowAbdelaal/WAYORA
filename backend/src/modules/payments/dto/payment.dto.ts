import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsMongoId } from 'class-validator';
import { PolicyBookingType } from './booking-policies.dto';
import { PaymentStatus } from '../schemas/payment.schema';
import { RefundStatus } from '../refund-status';

export class StartPaymentDto {
  @ApiProperty({ enum: PolicyBookingType })
  @IsEnum(PolicyBookingType)
  bookingType!: PolicyBookingType;

  @ApiProperty()
  @IsMongoId()
  bookingId!: string;
}

export class PaymentViewDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: PolicyBookingType })
  bookingType!: PolicyBookingType;

  @ApiProperty()
  bookingId!: string;

  @ApiProperty({ enum: PaymentStatus })
  status!: PaymentStatus;

  @ApiProperty({
    description: 'Amount in minor units of the platform currency.',
  })
  amount!: number;

  @ApiProperty()
  currency!: string;

  @ApiProperty({ format: 'date-time' })
  holdExpiresAt!: string;

  @ApiProperty({ enum: RefundStatus, nullable: true })
  refundStatus!: RefundStatus | null;
}

export class PaymentCheckoutDto extends PaymentViewDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Always null for embedded Wayora checkout; retained for older hosted sessions.',
  })
  checkoutUrl!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Client secret for Stripe Elements embedded in the Wayora checkout page.',
  })
  clientSecret!: string | null;
}
