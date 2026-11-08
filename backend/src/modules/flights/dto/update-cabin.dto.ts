import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, Min, ValidateIf } from 'class-validator';
import { KeepRawValue } from './configure-cabins.dto';

/**
 * Editable cabin fields (FLT-05): seat count and price only. Category and baggage allowance are not
 * editable and are rejected as unknown fields.
 */
export class UpdateCabinDto {
  @ApiPropertyOptional({
    example: 160,
    minimum: 1,
    description: 'New total seats; a whole number > 0 and not below the seats already booked plus currently held.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @KeepRawValue()
  @IsInt({ message: 'totalSeats must be a whole number' })
  @Min(1, { message: 'totalSeats must be greater than zero' })
  totalSeats?: number;

  @ApiPropertyOptional({
    example: 47500,
    minimum: 1,
    description:
      'New price per seat as a whole number in minor units of the single platform currency (PAY-04). Applies to new ' +
      'bookings only; existing bookings keep the price stored on them.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @KeepRawValue()
  @IsInt({ message: 'price must be a whole number of minor currency units' })
  @Min(1, { message: 'price must be greater than zero' })
  price?: number;
}
