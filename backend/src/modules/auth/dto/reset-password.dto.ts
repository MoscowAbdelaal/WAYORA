import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MinLength } from 'class-validator';

export class ResetPasswordDto {
  @ApiProperty({ writeOnly: true })
  @IsString()
  @MinLength(20)
  token!: string;

  @ApiProperty({ example: 'NewTravel2026', minLength: 8, writeOnly: true })
  @IsString()
  @MinLength(8)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, { message: 'newPassword must contain at least one letter and one digit' })
  newPassword!: string;
}
