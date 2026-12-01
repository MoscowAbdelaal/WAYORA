import { ApiProperty } from '@nestjs/swagger';
import { OmitType } from '@nestjs/swagger';
import { ItineraryReadResponseDto } from './itinerary-read-response.dto';
import { BudgetSummaryDto } from './budget-summary.dto';

class PublicAuthorDto {
  @ApiProperty() _id!: string;
  @ApiProperty() name!: string;
}

export class PublicItineraryDto extends OmitType(ItineraryReadResponseDto, ['ownerId'] as const) {
  @ApiProperty({ type: PublicAuthorDto }) author!: PublicAuthorDto;
}

export class PublicItineraryDetailDto extends PublicItineraryDto {
  @ApiProperty({ type: BudgetSummaryDto, description: 'Exact totals by source currency; no owner-profile FX conversion.' }) budget!: BudgetSummaryDto;
}

export class PublicItineraryListDto {
  @ApiProperty({ type: [PublicItineraryDto] }) items!: PublicItineraryDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() totalPages!: number;
}
