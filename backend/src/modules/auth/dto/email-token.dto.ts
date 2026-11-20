import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Length, Matches } from 'class-validator';

export class EmailTokenDto {
  @ApiProperty({ example: '64-character-hex-token', writeOnly: true })
  @IsString()
  @Length(64, 64)
  @Matches(/^[a-f\d]{64}$/i)
  token!: string;
}

export class EmailAddressDto {
  @ApiProperty({ example: 'amina@example.com' })
  @IsEmail()
  email!: string;
}
