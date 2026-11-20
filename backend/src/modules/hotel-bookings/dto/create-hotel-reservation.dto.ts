import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsInt, IsMongoId, IsString, Matches, Max, Min, ValidateNested } from 'class-validator';

export class CreateHotelReservationRoomDto {
  @ApiProperty({ example: '6712f8a64ed426807929a123' })
  @IsMongoId()
  roomId!: string;

  @ApiProperty({ example: 2, minimum: 0, description: 'Adults assigned to this room.' })
  @Type(() => Number)
  @IsInt({ message: 'adults must be a whole number' })
  @Min(0, { message: 'adults must be at least 0' })
  adults!: number;

  @ApiProperty({
    type: [Number],
    example: [4, 8],
    description: 'Age in whole years of each child assigned to this room. Each age is 0 through 17.',
  })
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true, message: 'Each child must be a whole number of years from 0 through 17' })
  @Min(0, { each: true, message: 'Each child must be a whole number of years from 0 through 17' })
  @Max(17, { each: true, message: 'Each child must be a whole number of years from 0 through 17' })
  children!: number[];
}

export class CreateHotelReservationDto {
  @ApiProperty({ example: '6712f8a64ed426807929a999' })
  @IsMongoId()
  hotelId!: string;

  @ApiProperty({ example: '2026-12-01' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'checkIn must be a calendar date (YYYY-MM-DD)' })
  checkIn!: string;

  @ApiProperty({ example: '2026-12-04' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'checkOut must be a calendar date (YYYY-MM-DD)' })
  checkOut!: string;

  @ApiProperty({ type: [CreateHotelReservationRoomDto], minItems: 1 })
  @IsArray()
  @ArrayMinSize(1, { message: 'Select at least one room' })
  @ValidateNested({ each: true })
  @Type(() => CreateHotelReservationRoomDto)
  rooms!: CreateHotelReservationRoomDto[];
}
