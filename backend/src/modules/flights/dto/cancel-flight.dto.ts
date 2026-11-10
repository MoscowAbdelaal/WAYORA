import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsIn } from 'class-validator';
import { KeepRawValue } from './configure-cabins.dto';

/** Explicit confirmation for the destructive cancellation, following the ACC-12 convention. */
export class CancelFlightDto {
  @ApiProperty({
    example: true,
    description:
      'Must be true to confirm cancellation. Cancelling cannot be undone: every Confirmed booking is cancelled with a ' +
      '100% refund, pending seat holds are released, and affected users are notified.',
  })
  @KeepRawValue()
  @IsBoolean({ message: 'confirmCancellation must be a boolean' })
  @IsIn([true], { message: 'confirmCancellation must be true' })
  confirmCancellation!: boolean;
}
