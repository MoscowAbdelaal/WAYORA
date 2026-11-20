import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsArray, IsInt, IsOptional, IsString, Matches, Min } from 'class-validator';

const toIdList = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined;
  const source = Array.isArray(value) ? value : [value];
  const items = source
    .map((item) => (typeof item === 'string' ? item.trim() : item))
    .filter((item) => item !== '');
  return items.length === 0 ? undefined : items;
};

/** Dates and an optional room selection for HTL-15. */
export class AvailableHotelRoomsQueryDto {
  @ApiProperty({ example: '2026-12-01', description: 'Stay start, YYYY-MM-DD. Must not be before today (UTC).' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'checkIn must be a calendar date (YYYY-MM-DD)' })
  checkIn!: string;

  @ApiProperty({ example: '2026-12-04', description: 'Exclusive stay end, YYYY-MM-DD. Must be after checkIn.' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'checkOut must be a calendar date (YYYY-MM-DD)' })
  checkOut!: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Room ids the caller wants to reserve. Every id must be free for the whole stay. Omit this to list every choosable room.',
  })
  @IsOptional()
  @Transform(toIdList)
  @IsArray()
  @IsString({ each: true })
  roomIds?: string[];

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    description: 'When room ids are sent, their combined maximum occupancy must fit this many guests.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'guests must be a whole number' })
  @Min(1, { message: 'guests must be at least 1' })
  guests?: number;
}
