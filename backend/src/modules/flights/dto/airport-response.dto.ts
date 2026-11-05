import { ApiProperty } from '@nestjs/swagger';

export class AirportCityDto {
  @ApiProperty({ example: 'cairo', description: 'Canonical city_id from the seeded Cities.csv records.' })
  city_id!: string;

  @ApiProperty({ example: 'Cairo', description: 'City display name resolved from the seeded Cities.csv records.' })
  name!: string;
}

export class AirportCountryDto {
  @ApiProperty({ example: 'EG', description: 'Canonical country code from the seeded Countries.csv records.' })
  code!: string;

  @ApiProperty({ example: 'Egypt', description: 'Country display name resolved from the seeded Countries.csv records.' })
  name!: string;
}

export class AirportDto {
  @ApiProperty({ example: 'CAI', description: 'Canonical IATA airport code from Airports.csv.' })
  iata_code!: string;

  @ApiProperty({ example: 'Cairo International Airport' })
  name!: string;

  @ApiProperty({ example: 'cairo', description: 'Reference to the seeded Cities.csv record.' })
  city_id!: string;

  @ApiProperty({ example: 'EG', description: 'Reference to the seeded Countries.csv code.' })
  country_code!: string;

  @ApiProperty({ example: 'Africa/Cairo', description: 'IANA time-zone identifier as supplied in Airports.csv.' })
  time_zone!: string;

  @ApiProperty({ type: AirportCityDto })
  city!: AirportCityDto;

  @ApiProperty({ type: AirportCountryDto })
  country!: AirportCountryDto;
}

export class AirportListResponseDto {
  @ApiProperty({ type: [AirportDto] })
  airports!: AirportDto[];
}
