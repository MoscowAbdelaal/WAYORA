import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
export class ItineraryActivityDto {
  @ApiProperty({ example: 'Visit the Egyptian Museum' }) @IsString() @Length(2, 160) title!: string;
  @ApiPropertyOptional({ example: 'Explore the museum collections.' }) @IsOptional() @IsString() @Length(0, 2000) description?: string;
  @ApiPropertyOptional({ example: 'Tahrir Square' }) @IsOptional() @IsString() @Length(0, 250) location?: string;
  @ApiProperty({ example: 1, minimum: 1, maximum: 60 }) @Type(() => Number) @IsInt() @Min(1) @Max(60) dayNumber!: number;
  @ApiPropertyOptional({ example: '10:30', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' }) @IsOptional() @IsString() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) startTime?: string;
  @ApiPropertyOptional({ example: 90, minimum: 1, maximum: 1440 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1440) durationMinutes?: number;
}
