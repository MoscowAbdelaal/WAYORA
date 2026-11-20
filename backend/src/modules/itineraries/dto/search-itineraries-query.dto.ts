import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
export class SearchItinerariesQueryDto {
  @ApiPropertyOptional({ example: 'Cairo' }) @IsOptional() @IsString() @Transform(({ value }) => typeof value === 'string' ? value.trim() : value) city?: string;
  @ApiPropertyOptional({ example: 'Egypt' }) @IsOptional() @IsString() @Transform(({ value }) => typeof value === 'string' ? value.trim() : value) country?: string;
  @ApiPropertyOptional({ example: 'museum' }) @IsOptional() @IsString() @Transform(({ value }) => typeof value === 'string' ? value.trim() : value) q?: string;
  @ApiPropertyOptional({ example: 1, default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ example: 20, default: 20, maximum: 100 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
}
