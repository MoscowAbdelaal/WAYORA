import { ApiProperty } from '@nestjs/swagger';
import { CabinType } from '../cabin-type';

export class SeatMapSeatDto {
  @ApiProperty({ example: '12A', description: 'Row + letter, unique within the cabin.' })
  seatId!: string;

  @ApiProperty({ example: 12 })
  row!: number;

  @ApiProperty({ example: 'A' })
  letter!: string;

  @ApiProperty({ example: true, description: 'False when a passenger of an active booking holds this seat. Never says who.' })
  available!: boolean;
}

export class SeatMapCabinDto {
  @ApiProperty({ example: '6712f8a64ed426807929a999', description: 'Cabin ID; seat IDs are numbered within each cabin.' })
  cabinId!: string;

  @ApiProperty({ enum: CabinType, example: CabinType.Economy })
  type!: CabinType;

  @ApiProperty({ example: ['A', 'B', 'C', 'D', 'E', 'F'], description: 'Seat letters of a full row, in order.' })
  seatLetters!: string[];

  @ApiProperty({ example: 25, description: 'Number of rows (the last row may be partial).' })
  rows!: number;

  @ApiProperty({ type: [SeatMapSeatDto], description: 'Every seat of the cabin, in row then letter order.' })
  seats!: SeatMapSeatDto[];
}

/** Seat map of a publicly visible flight (FLT-28, optional). */
export class SeatMapResponseDto {
  @ApiProperty({ example: '6712f8a64ed426807929a789' })
  flightId!: string;

  @ApiProperty({ type: [SeatMapCabinDto], description: 'One entry per configured cabin, in category order.' })
  cabins!: SeatMapCabinDto[];
}
