import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsIn } from 'class-validator';

export class DeactivateAccountDto {
  @ApiProperty({
    example: true,
    description: 'Must be true to confirm permanent account deactivation.',
  })
  @IsBoolean()
  @IsIn([true], { message: 'confirmDeactivation must be true' })
  confirmDeactivation!: boolean;
}
