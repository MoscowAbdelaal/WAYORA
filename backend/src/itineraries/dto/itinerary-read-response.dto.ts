import { ApiProperty, OmitType } from '@nestjs/swagger';
import { ItineraryActivityResponseDto } from './itinerary-activity.dto';
import { TransportCostResponseDto } from './transport-cost.dto';
import { BudgetEntryResponseDto } from './budget-entry.dto';
import { CurrencyBudgetTotalsDto, UnresolvedActivityCostDto } from './budget-summary.dto';
import { ItineraryBookingLinkResponseDto } from './itinerary-booking-link.dto';

class ItineraryCountryDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}

class ItineraryCityDto {
  @ApiProperty() city_id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() country_code!: string;
}

class EmbeddedBookingLinkDto extends OmitType(ItineraryBookingLinkResponseDto, ['dayId'] as const) {}
class ItineraryDayResponseDto {
  @ApiProperty({ type: [EmbeddedBookingLinkDto], required: false, description: 'Owner-only booking references; omitted in Public views and empty in clones.' }) bookingLinks?: EmbeddedBookingLinkDto[];
  @ApiProperty({ type: [BudgetEntryResponseDto] }) budgetEntries!: BudgetEntryResponseDto[];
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
    deprecated: true, description: 'Deprecated scalar stays null; use exact per-currency budgetSubtotals.' })
  budgetSubtotal!: number | null;
  @ApiProperty({ type: [CurrencyBudgetTotalsDto] }) budgetSubtotals!: CurrencyBudgetTotalsDto[];
  @ApiProperty({ type: [UnresolvedActivityCostDto] }) unresolvedCosts!: UnresolvedActivityCostDto[];
  @ApiProperty({ type: String, enum: ['complete', 'incomplete'], description: 'Incomplete when a member day has priced activities without currency.' })
  budgetStatus!: 'complete' | 'incomplete';
  @ApiProperty() cityId!: string;
  @ApiProperty({ type: ItineraryCityDto }) city!: ItineraryCityDto;
  @ApiProperty({ type: [String] }) dayIds!: string[];
  @ApiProperty() startDayNumber!: number;
  @ApiProperty() endDayNumber!: number;
  @ApiProperty() numberOfDays!: number;
  @ApiProperty({ format: 'date' }) startDate!: string;
  @ApiProperty({ format: 'date' }) endDate!: string;
}

class ItineraryAttributionDto {
  @ApiProperty() sourceItineraryId!: string;
  @ApiProperty() authorId!: string;
  @ApiProperty({ description: 'Source author name at clone time; retained if original is removed.' }) authorName!: string;
}

export class ItineraryReadResponseDto {
  @ApiProperty({ type: ItineraryAttributionDto, required: false }) attribution?: ItineraryAttributionDto;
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
