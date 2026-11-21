import { ApiProperty } from '@nestjs/swagger';
import { IsMongoId } from 'class-validator';

export class ChangeFlightBookingDto {
  @ApiProperty({ description: 'Replacement flight ID on the same route.' })
  @IsMongoId()
  replacementFlightId!: string;

  @ApiProperty({ description: 'Cabin ID on the replacement flight; its category must match the original.' })
  @IsMongoId()
  replacementCabinId!: string;
}
