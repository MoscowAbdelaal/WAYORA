import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsMongoId, Max, Min } from 'class-validator';

/** Request to reserve seats on an existing scheduled flight. */
export class CreateBookingDto {
  @ApiProperty({
    example: '6712f8a64ed426807929a789',
    description: 'MongoDB ID of an existing scheduled flight.',
  })
  @IsMongoId()
  flightId!: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 9, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(9)
  passengerCount = 1;
}
