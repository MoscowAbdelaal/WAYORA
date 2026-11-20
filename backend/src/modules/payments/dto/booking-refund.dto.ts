import { ApiProperty } from '@nestjs/swagger';
import { RefundStatus } from '../refund-status';

export class BookingRefundDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: { value: 12000, currency: 'EGP' } })
  amount!: { value: number; currency: string };

  @ApiProperty({ enum: RefundStatus })
  status!: RefundStatus;
}
