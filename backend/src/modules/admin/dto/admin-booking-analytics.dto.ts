import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, Matches } from 'class-validator';
import type { PlatformMoney } from '../../../common/currency/platform-money';
import { AdminBookingType } from '../booking-read-repository';

export class AdminBookingAnalyticsQueryDto {
  @ApiProperty({ format: 'date', example: '2026-11-01' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  dateFrom!: string;

  @ApiProperty({ format: 'date', example: '2026-11-30' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  dateTo!: string;
}

class AnalyticsRevenueDto implements PlatformMoney {
  @ApiProperty({
    type: 'integer',
    example: 12500,
    description: 'Net revenue in minor units.',
  })
  value!: number;

  @ApiProperty({ example: 'EGP' })
  currency!: string;
}

class ProviderAnalyticsDto {
  @ApiProperty({ enum: AdminBookingType })
  bookingType!: AdminBookingType;

  @ApiProperty()
  providerId!: string;

  @ApiProperty({ type: String, nullable: true })
  providerName!: string | null;

  @ApiProperty({ type: 'integer' })
  bookingCount!: number;

  @ApiProperty({ type: AnalyticsRevenueDto })
  revenue!: AnalyticsRevenueDto;
}

export class AdminBookingAnalyticsResponseDto {
  @ApiProperty({ type: AdminBookingAnalyticsQueryDto })
  period!: AdminBookingAnalyticsQueryDto;

  @ApiProperty({ type: [ProviderAnalyticsDto] })
  providers!: ProviderAnalyticsDto[];
}
