import { ApiProperty } from '@nestjs/swagger';

export class ReferenceCountryDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) currency!: string | null;
}

export class ReferenceCityDto {
  @ApiProperty() city_id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() country_code!: string;
}

export class ReferenceAttractionDto {
  @ApiProperty() attraction_id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() city_id!: string;
}

export class ReferenceDataResponseDto {
  @ApiProperty({ type: [ReferenceCountryDto] }) countries!: ReferenceCountryDto[];
  @ApiProperty({ type: [ReferenceCityDto] }) cities!: ReferenceCityDto[];
  @ApiProperty({ type: [ReferenceAttractionDto] }) attractions!: ReferenceAttractionDto[];
}
