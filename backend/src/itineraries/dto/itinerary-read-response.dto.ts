import { ApiProperty } from '@nestjs/swagger';

class ItineraryCountryDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}

class ItineraryCityDto {
  @ApiProperty() city_id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() country_code!: string;
}

export class ItineraryReadResponseDto {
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
