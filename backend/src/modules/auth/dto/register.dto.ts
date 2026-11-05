import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsString,
  Matches,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'Amina Hassan' })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'name must not be blank' })
  name!: string;

  @ApiProperty({ example: 'amina@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Travel2026', minLength: 8, writeOnly: true })
  @IsString()
  @MinLength(8)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'password must contain at least one letter and one digit',
  })
  password!: string;

  @ApiProperty({
    example: true,
    description: 'Consent to the terms and privacy policy',
  })
  @IsBoolean()
  @IsIn([true], { message: 'termsAndPrivacyConsent must be true' })
  termsAndPrivacyConsent!: boolean;
}
