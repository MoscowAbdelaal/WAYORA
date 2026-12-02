import { ApiProperty } from '@nestjs/swagger';

export class AdminAccountSelectionDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() email!: string;
  @ApiProperty() role!: string;
  @ApiProperty() status!: string;
}

export class AdminAirlineSelectionDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() code!: string;
  @ApiProperty() status!: string;
}

export class AdminHotelSelectionDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() cityId!: string;
  @ApiProperty({ type: String, nullable: true }) cityName!: string | null;
  @ApiProperty() countryCode!: string;
  @ApiProperty() status!: string;
}

export class AdminSelectionOptionsResponseDto {
  @ApiProperty({ type: [AdminAccountSelectionDto] }) accounts!: AdminAccountSelectionDto[];
  @ApiProperty({ type: [AdminAirlineSelectionDto] }) airlines!: AdminAirlineSelectionDto[];
  @ApiProperty({ type: [AdminHotelSelectionDto] }) hotels!: AdminHotelSelectionDto[];
}
