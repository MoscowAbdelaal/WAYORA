import { ApiProperty } from '@nestjs/swagger';
import { CabinType } from '../cabin-type';

export class CabinResponseDto {
  @ApiProperty({ example: '6712f8a64ed426807929a999', description: 'Cabin ID (used by later cabin edits).' })
  id!: string;

  @ApiProperty({ enum: CabinType, example: CabinType.Economy })
  type!: CabinType;

  @ApiProperty({ example: 150 })
  totalSeats!: number;

  @ApiProperty({ example: 45050, description: 'Minor units of the platform currency (PAY-04).' })
  price!: number;

  @ApiProperty({ description: 'Configured platform transaction currency code (PAY-04).' })
  currency!: string;

  @ApiProperty({ example: 1, description: 'Bags.' })
  freeBaggageAllowance!: number;

  @ApiProperty({ example: 23, description: 'Kilograms per bag.' })
  maxBaggageWeightKg!: number;
}

export class CabinInventoryResponseDto extends CabinResponseDto {
  @ApiProperty({ example: 12, description: 'Seats in Confirmed bookings.' })
  bookedSeats!: number;

  @ApiProperty({ example: 3, description: 'Seats in unexpired payment holds.' })
  heldSeats!: number;
}

export class UpdatedCabinResponseDto {
  @ApiProperty({ example: '6712f8a64ed426807929a789' })
  flightId!: string;

  @ApiProperty({ type: CabinInventoryResponseDto })
  cabin!: CabinInventoryResponseDto;
}

export class FlightCabinsResponseDto {
  @ApiProperty({ example: '6712f8a64ed426807929a789' })
  flightId!: string;

  @ApiProperty({ type: [CabinResponseDto], description: 'All cabins configured on the flight.' })
  cabins!: CabinResponseDto[];
}
