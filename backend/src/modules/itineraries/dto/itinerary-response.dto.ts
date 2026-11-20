import { ApiProperty } from '@nestjs/swagger';
import { ItineraryVisibility } from '../schemas/itinerary.schema';
export class ItineraryActivityResponseDto {
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty() location!: string;
  @ApiProperty() dayNumber!: number;
  @ApiProperty({ nullable: true }) startTime?: string | null;
  @ApiProperty({ nullable: true }) durationMinutes?: number | null;
}
export class ItineraryResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() ownerId!: string;
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty() destinationCity!: string;
  @ApiProperty() destinationCountry!: string;
  @ApiProperty() startDate!: string;
  @ApiProperty() endDate!: string;
  @ApiProperty({ enum: ItineraryVisibility }) visibility!: ItineraryVisibility;
  @ApiProperty({ type: [ItineraryActivityResponseDto] }) activities!: ItineraryActivityResponseDto[];
  @ApiProperty({ nullable: true }) clonedFromId?: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() updatedAt!: string;
}
