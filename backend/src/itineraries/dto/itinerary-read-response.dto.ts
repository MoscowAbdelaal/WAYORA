import { ApiProperty } from '@nestjs/swagger';
import { ItineraryActivityResponseDto } from './itinerary-activity.dto';
import { TransportCostResponseDto } from './transport-cost.dto';

class ItineraryCountryDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}

class ItineraryCityDto {
  @ApiProperty() city_id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() country_code!: string;
}

class ItineraryDayResponseDto {
  @ApiProperty({ type: [ItineraryActivityResponseDto], description: 'Day activities with stable IDs; optional decimal costs remain available for ITN-14.' })
  activities!: ItineraryActivityResponseDto[];
  @ApiProperty() _id!: string;
  @ApiProperty() cityId!: string;
  @ApiProperty() notes!: string;
  @ApiProperty({ minimum: 1, maximum: 60 }) dayNumber!: number;
  @ApiProperty({ format: 'date' }) date!: string;
  @ApiProperty({ type: ItineraryCityDto }) city!: ItineraryCityDto;
}

class ItineraryCityGroupDto {
  @ApiProperty({ type: 'number', nullable: true, example: null,
    description: 'Currently null: budget amounts, currency and aggregation are pending ITN-14. Never interpret null as zero.' })
  budgetSubtotal!: number | null;
  @ApiProperty({ type: String, enum: ['pending-itn14'], description: 'Budget calculation is not yet available.' })
  budgetStatus!: 'pending-itn14';
  @ApiProperty() cityId!: string;
  @ApiProperty({ type: ItineraryCityDto }) city!: ItineraryCityDto;
  @ApiProperty({ type: [String] }) dayIds!: string[];
  @ApiProperty() startDayNumber!: number;
  @ApiProperty() endDayNumber!: number;
  @ApiProperty() numberOfDays!: number;
  @ApiProperty({ format: 'date' }) startDate!: string;
  @ApiProperty({ format: 'date' }) endDate!: string;
}

export class ItineraryReadResponseDto {
  @ApiProperty({ type: [TransportCostResponseDto], description: 'Original transport amounts/currencies and stable day/city references; no conversion or totals.' })
  transportCosts!: TransportCostResponseDto[];
  @ApiProperty({ type: [ItineraryCityGroupDto] }) cityGroups!: ItineraryCityGroupDto[];
  @ApiProperty({ type: [ItineraryDayResponseDto], maxItems: 60 }) days!: ItineraryDayResponseDto[];
  @ApiProperty() _id!: string;
  @ApiProperty() ownerId!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: [ItineraryCountryDto] }) countries!: ItineraryCountryDto[];
  @ApiProperty({ type: [ItineraryCityDto] }) cities!: ItineraryCityDto[];
  @ApiProperty({ type: [String] }) cityIds!: string[];
  @ApiProperty({ format: 'date-time' }) startDate!: string;
  @ApiProperty({ minimum: 0 }) numberOfDays!: number;
  @ApiProperty({ enum: ['Private', 'Public'] }) visibility!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}

export class ItineraryListResponseDto {
  @ApiProperty({ type: [ItineraryReadResponseDto] }) items!: ItineraryReadResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() totalPages!: number;
}
