import { ApiProperty } from '@nestjs/swagger';
import { CancellationTierDto } from './cancellation-policy.dto';

export class CancellationPolicyResponseDto {
  @ApiProperty({ example: '6712f8a64ed426807929a456' })
  airlineId!: string;

  @ApiProperty({ example: true, description: 'False until the airline saves a policy; every cancellation then refunds 0%.' })
  configured!: boolean;

  @ApiProperty({ example: 3, description: 'Increases on every save; 0 when not configured. Bookings store the version they accepted.' })
  version!: number;

  @ApiProperty({ type: [CancellationTierDto], description: 'Tiers sorted ascending by daysBeforeDeparture.' })
  tiers!: CancellationTierDto[];

  @ApiProperty({ example: '2026-11-10T12:00:00.000Z', nullable: true, type: String })
  updatedAt!: string | null;
}
