import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ListItinerariesQueryDto } from './list-itineraries-query.dto';

export class SearchPublicItinerariesQueryDto extends ListItinerariesQueryDto {
  @ApiPropertyOptional({ type: String, maxLength: 100, description: 'Literal, case-insensitive title or canonical country/city name match.' })
  @IsOptional() @IsString() @MaxLength(100)
  keyword?: string;

  @ApiPropertyOptional({ type: 'integer', minimum: 0, maximum: 60 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(60)
  minDuration?: number;

  @ApiPropertyOptional({ type: 'integer', minimum: 0, maximum: 60 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(60)
  maxDuration?: number;

  @ApiPropertyOptional({ type: String, description: 'Canonical Countries.csv code, e.g. EG.' })
  @IsOptional() @IsString() @Matches(/^[A-Z]{2}$/)
  country?: string;

  @ApiPropertyOptional({ type: String, maxLength: 100, description: 'Canonical Cities.csv city_id, not a display name.' })
  @IsOptional() @IsString() @Matches(/\S/) @MaxLength(100)
  cityId?: string;
}
