import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsInt, IsNumber, Max, Min, ValidateNested } from 'class-validator';
import { KeepRawValue } from '../../flights/dto/configure-cabins.dto';

export class CancellationTierDto {
  @ApiProperty({
    example: 14,
    minimum: 0,
    description: 'Whole days before departure (>= 0) from which this tier applies. Must be unique within the policy.',
  })
  @KeepRawValue()
  @IsInt({ message: 'daysBeforeDeparture must be a whole number' })
  @Min(0, { message: 'daysBeforeDeparture must not be negative' })
  daysBeforeDeparture!: number;

  @ApiProperty({ example: 50, minimum: 0, maximum: 100, description: 'Refund percentage, 0-100 inclusive (decimals allowed, e.g. 12.5).' })
  @KeepRawValue()
  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: 'refundPercentage must be a number' })
  @Min(0, { message: 'refundPercentage must be at least 0' })
  @Max(100, { message: 'refundPercentage must be at most 100' })
  refundPercentage!: number;
}

/**
 * The complete cancellation policy (FLT-09). PUT replaces the whole policy, so the full tier list is
 * required; an empty list is allowed and means every cancellation refunds 0%.
 */
export class CancellationPolicyDto {
  @ApiProperty({
    type: [CancellationTierDto],
    example: [
      { daysBeforeDeparture: 30, refundPercentage: 100 },
      { daysBeforeDeparture: 14, refundPercentage: 50 },
      { daysBeforeDeparture: 7, refundPercentage: 25 },
    ],
    description:
      'All tiers, in any order (stored sorted by threshold). On cancellation, the tier with the highest ' +
      'daysBeforeDeparture that does not exceed the days remaining applies; if none applies the refund is 0%. ' +
      "Days remaining are calendar days between the cancellation date and the departure date in the departure airport's time zone.",
  })
  @IsArray({ message: 'tiers must be a list of cancellation tiers' })
  @ValidateNested({ each: true })
  @Type(() => CancellationTierDto)
  tiers!: CancellationTierDto[];
}
