import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';
import { KeepRawValue } from '../../flights/dto/configure-cabins.dto';

/**
 * Full extra-baggage policy (FLT-08). Used with PUT, so it replaces the whole policy and both fields
 * are required. Weight is not part of the policy: extra bags inherit the cabin's maxBaggageWeightKg.
 */
export class BaggagePolicyDto {
  @ApiProperty({
    example: 15000,
    minimum: 1,
    description:
      'Price per extra bag as a whole number in minor units of the single platform currency (PAY-04), e.g. 15000 = ' +
      '150.00. Must be greater than zero, also when maxExtraBagsPerPassenger is 0. No currency is accepted; the server ' +
      'assigns the configured platform currency and never converts.',
  })
  @KeepRawValue()
  @IsInt({ message: 'extraBagPrice must be a whole number of minor currency units' })
  @Min(1, { message: 'extraBagPrice must be greater than zero' })
  extraBagPrice!: number;

  @ApiProperty({
    example: 2,
    minimum: 0,
    description: 'Maximum extra bags per passenger (whole number >= 0). 0 means no extra bags may be added.',
  })
  @KeepRawValue()
  @IsInt({ message: 'maxExtraBagsPerPassenger must be a whole number' })
  @Min(0, { message: 'maxExtraBagsPerPassenger must not be negative' })
  maxExtraBagsPerPassenger!: number;
}
