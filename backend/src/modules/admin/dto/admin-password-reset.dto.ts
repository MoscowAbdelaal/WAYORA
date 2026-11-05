import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MinLength } from 'class-validator';

export class AdminPasswordResetDto {
  @ApiProperty({
    example: 'TempPass2026',
    minLength: 8,
    writeOnly: true,
    description: 'Temporary password to give the account holder. They must change it after logging in.',
  })
  @IsString()
  @MinLength(8)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'temporaryPassword must contain at least one letter and one digit',
  })
  temporaryPassword!: string;
}
