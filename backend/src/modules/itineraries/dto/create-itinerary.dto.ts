import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, IsEnum, IsOptional, IsString, Length, ValidateNested } from 'class-validator';
import { ItineraryVisibility } from '../schemas/itinerary.schema';
import { ItineraryActivityDto } from './itinerary-activity.dto';
export class CreateItineraryDto {
  @ApiProperty({ example: 'A weekend in Cairo' }) @IsString() @Length(3, 160) title!: string;
  @ApiProperty({ example: 'A two-day cultural trip around Cairo.' }) @IsString() @Length(10, 4000) description!: string;
  @ApiProperty({ example: 'Cairo' }) @IsString() @Length(2, 100) destinationCity!: string;
  @ApiProperty({ example: 'Egypt' }) @IsString() @Length(2, 100) destinationCountry!: string;
  @ApiProperty({ example: '2027-01-10' }) @IsDateString() startDate!: string;
  @ApiProperty({ example: '2027-01-11' }) @IsDateString() endDate!: string;
  @ApiPropertyOptional({ enum: ItineraryVisibility, default: ItineraryVisibility.Private }) @IsOptional() @IsEnum(ItineraryVisibility) visibility?: ItineraryVisibility;
  @ApiPropertyOptional({ type: [ItineraryActivityDto] }) @IsOptional() @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => ItineraryActivityDto) activities?: ItineraryActivityDto[];
}
