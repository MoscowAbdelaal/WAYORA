import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsMongoId, Max, Min } from 'class-validator';

export class ReorderItineraryDayDto {
  @ApiProperty({ type: String, description: 'Stable _id of a day belonging to this itinerary.' })
  @Transform(({ obj, key }) => obj[key])
  @IsMongoId()
  dayId!: string;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: 60, example: 2, description: 'One-based position in the resulting order; cannot exceed the current number of days.' })
  @Transform(({ obj, key }) => obj[key])
  @IsInt()
  @Min(1)
  @Max(60)
  position!: number;
}
