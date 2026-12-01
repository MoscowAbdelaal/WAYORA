import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { TripType } from '../../flights/round-trip';

export class CreateFlightBookingPassengerDto {
  @ApiProperty({ example: 'Amira' })
  @IsString()
  @MaxLength(100)
  firstName!: string;

  @ApiProperty({ example: 'Hassan' })
  @IsString()
  @MaxLength(100)
  lastName!: string;

  @ApiProperty({ example: 'amira@example.com' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 1, minimum: 0, default: 0 })
  @IsInt()
  @Min(0)
  extraBags = 0;
}

export class CreateFlightBookingDto {
  @ApiProperty({ enum: TripType, required: false, default: TripType.OneWay })
  @IsOptional()
  @IsEnum(TripType)
  tripType?: TripType;

  @ApiProperty({ example: '6712f8a64ed426807929a123' })
  @IsMongoId()
  flightId!: string;

  @ApiProperty({ example: '6712f8a64ed426807929a999' })
  @IsMongoId()
  cabinId!: string;

  @ApiProperty({ example: '6712f8a64ed426807929a456', required: false })
  @IsOptional()
  @IsMongoId()
  returnFlightId?: string;

  @ApiProperty({ example: '6712f8a64ed426807929a789', required: false })
  @IsOptional()
  @IsMongoId()
  returnCabinId?: string;

  @ApiProperty({ type: [CreateFlightBookingPassengerDto], minItems: 1 })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateFlightBookingPassengerDto)
  passengers!: CreateFlightBookingPassengerDto[];
}
