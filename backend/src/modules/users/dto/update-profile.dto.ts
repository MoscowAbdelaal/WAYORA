import { Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsPhoneNumber, IsString, Matches, ValidateIf } from 'class-validator';
import { SUPPORTED_CURRENCIES } from '../../../common/reference/currencies';
import type { SupportedCurrency } from '../../../common/reference/currencies';

export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'Amina Hassan' })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'name must not be blank' })
  name?: string;

  @ApiPropertyOptional({ example: '+201012345678', description: 'International phone number.' })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsPhoneNumber()
  phoneNumber?: string;

  @ApiPropertyOptional({
    example: 'EGP',
    enum: SUPPORTED_CURRENCIES,
    description: 'Supported values: USD, EUR, GBP, EGP, SAR, AED.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toUpperCase() : value)
  @IsString()
  @IsIn(SUPPORTED_CURRENCIES, {
    message: `preferredCurrency must be one of: ${SUPPORTED_CURRENCIES.join(', ')}`,
  })
  preferredCurrency?: SupportedCurrency;
}
