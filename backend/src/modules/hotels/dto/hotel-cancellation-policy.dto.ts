import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsInt, IsNumber, IsOptional, IsString, Matches, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import { KeepRawValue } from '../../flights/dto/configure-cabins.dto';
import { HOTEL_CLOCK_TIME, hotelClockTimeMessage } from './hotel-fields';

export class HotelCancellationTierDto {
  @ApiProperty({ example: 7, minimum: 0, description: 'Whole days before check-in. Unique within the policy.' })
  @KeepRawValue()
  @IsInt({ message: 'daysBeforeCheckIn must be a whole number' })
  @Min(0, { message: 'daysBeforeCheckIn must be at least 0' })
  daysBeforeCheckIn!: number;

  @ApiProperty({ example: 50, minimum: 0, maximum: 100, description: 'Refund percentage from 0 to 100 inclusive. Decimals are allowed.' })
  @KeepRawValue()
  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: 'refundPercentage must be a number' })
  @Min(0, { message: 'refundPercentage must be at least 0' })
  @Max(100, { message: 'refundPercentage must be at most 100' })
  refundPercentage!: number;
}

/**
 * PUT /api/hotels/:id/policies. Send times, tiers, or both.
 * Omitting tiers leaves the cancellation policy unchanged. An empty tiers list replaces it with no tiers.
 */
export class SetHotelPoliciesDto {
  @ApiPropertyOptional({ example: '15:00', description: 'Required together with checkOutTime. Local HH:mm.' })
  @ValidateIf((body: SetHotelPoliciesDto) => body.checkInTime !== undefined || body.checkOutTime !== undefined)
  @IsString()
  @Matches(HOTEL_CLOCK_TIME, { message: hotelClockTimeMessage('checkInTime') })
  checkInTime?: string;

  @ApiPropertyOptional({ example: '11:00', description: 'Required together with checkInTime. Local HH:mm.' })
  @ValidateIf((body: SetHotelPoliciesDto) => body.checkInTime !== undefined || body.checkOutTime !== undefined)
  @IsString()
  @Matches(HOTEL_CLOCK_TIME, { message: hotelClockTimeMessage('checkOutTime') })
  checkOutTime?: string;

  @ApiPropertyOptional({ type: [HotelCancellationTierDto], description: 'Replacement cancellation tiers. Empty means every cancellation refunds 0%.' })
  @IsOptional()
  @IsArray({ message: 'tiers must be a list of cancellation tiers' })
  @ValidateNested({ each: true })
  @Type(() => HotelCancellationTierDto)
  tiers?: HotelCancellationTierDto[];
}

export class HotelCancellationPolicyViewDto {
  @ApiProperty({ example: false })
  configured!: boolean;

  @ApiProperty({ example: 1, description: '0 until a policy is saved. Each replacement increments it.' })
  version!: number;

  @ApiProperty({ type: [HotelCancellationTierDto] })
  tiers!: HotelCancellationTierDto[];
}

export class HotelPoliciesResponseDto {
  @ApiProperty({ example: '15:00', nullable: true, type: String })
  checkInTime!: string | null;

  @ApiProperty({ example: '11:00', nullable: true, type: String })
  checkOutTime!: string | null;

  @ApiProperty({ type: HotelCancellationPolicyViewDto })
  cancellationPolicy!: HotelCancellationPolicyViewDto;
}

export class HotelRefundQueryDto {
  @ApiProperty({ example: 7, description: 'Whole days remaining before check-in. The reservation workflow calculates this.' })
  @Type(() => Number)
  @IsInt({ message: 'daysRemaining must be a whole number' })
  daysRemaining!: number;
}

export class HotelCancellationRefundDto {
  @ApiProperty({ example: 25, description: '0 when no tier applies. This does not execute a Stripe refund.' })
  refundPercentage!: number;

  @ApiProperty({ example: 7 })
  daysRemaining!: number;

  @ApiProperty({ type: HotelCancellationTierDto, nullable: true })
  appliedTier!: HotelCancellationTierDto | null;
}
