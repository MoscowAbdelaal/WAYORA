import { ApiProperty } from '@nestjs/swagger';

export enum ExtraBaggageRuleSource {
  /** The cabin's own override. */
  Cabin = 'cabin',
  /** The airline-wide default. */
  Airline = 'airline',
  /** Nothing configured: no extra bags may be added. */
  None = 'none',
}

export class AirlineBaggagePolicyResponseDto {
  @ApiProperty({ example: '6712f8a64ed426807929a456' })
  airlineId!: string;

  @ApiProperty({ example: true, description: 'False when the airline has not set a default policy yet.' })
  configured!: boolean;

  @ApiProperty({ example: 15000, nullable: true, type: Number, description: 'Minor units of the platform currency.' })
  extraBagPrice!: number | null;

  @ApiProperty({ example: 'EGP', nullable: true, type: String, description: 'Platform currency (PAY-04).' })
  currency!: string | null;

  @ApiProperty({ example: 2, nullable: true, type: Number, description: '0 means no extra bags may be added.' })
  maxExtraBagsPerPassenger!: number | null;
}

/** The extra-baggage rules that apply to one cabin of one flight, for the booking workflow (FLT-19). */
export class ExtraBaggageRulesResponseDto {
  @ApiProperty({ example: '6712f8a64ed426807929a789' })
  flightId!: string;

  @ApiProperty({ example: '6712f8a64ed426807929a999' })
  cabinId!: string;

  @ApiProperty({ enum: ExtraBaggageRuleSource, example: ExtraBaggageRuleSource.Airline })
  source!: ExtraBaggageRuleSource;

  @ApiProperty({ example: 15000, nullable: true, type: Number, description: 'Minor units; null when nothing is configured.' })
  extraBagPrice!: number | null;

  @ApiProperty({ example: 'EGP', nullable: true, type: String })
  currency!: string | null;

  @ApiProperty({ example: 2, description: '0 when nothing is configured or extra bags are not allowed.' })
  maxExtraBagsPerPassenger!: number;

  @ApiProperty({ example: 23, description: "The cabin's maxBaggageWeightKg, which also applies to every extra bag." })
  maxWeightPerBagKg!: number;
}
