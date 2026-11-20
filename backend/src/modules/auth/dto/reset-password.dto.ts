import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches, MinLength } from 'class-validator';

export class ResetPasswordDto {
  @ApiProperty({ example: '64-character-hex-token', writeOnly: true })
  @IsString()
  @Length(64, 64)
  @Matches(/^[a-f\d]{64}$/i)
  token!: string;

  @ApiProperty({ example: 'NewTravel2026', minLength: 8, writeOnly: true })
  @IsString()
  @MinLength(8)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'newPassword must contain at least one letter and one digit',
  })
  newPassword!: string;
}
