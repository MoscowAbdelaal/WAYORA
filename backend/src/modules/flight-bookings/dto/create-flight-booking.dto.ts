import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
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

  @ApiProperty({ example: '1990-04-10', format: 'date', description: 'Passenger date of birth (YYYY-MM-DD).' })
  @IsDateString({ strict: true }, { message: 'dateOfBirth must be a valid date in YYYY-MM-DD format' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'dateOfBirth must be in YYYY-MM-DD format' })
  dateOfBirth!: string;

  @ApiProperty({ example: 'A12345678', minLength: 1, maxLength: 64, description: 'Passport or national ID number. Never returned by booking read APIs.' })
  @IsString()
  @Matches(/\S/, { message: 'passportOrIdNumber must not be empty' })
  @MaxLength(64)
  passportOrIdNumber!: string;

  @ApiProperty({ example: 1, minimum: 0, default: 0 })
  @IsInt()
  @Min(0)
  extraBags = 0;

  @ApiProperty({ type: [Number], example: [12.5], default: [], description: 'Weight in kg for each extra bag; number of entries must equal extraBags. The server enforces each cabin\'s maximum weight per bag.' })
  @IsArray()
  @IsNumber({ allowNaN: false, allowInfinity: false }, { each: true })
  @Min(0.01, { each: true })
  extraBagWeightsKg: number[] = [];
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
