import { Transform } from 'class-transformer';
import { IsInt, IsMongoId, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ReorderItineraryActivityDto {
  @ApiProperty({ description: 'Stable day ID containing the activity.' })
  @Transform(({ obj, key }) => obj[key])
  @IsMongoId()
  dayId!: string;

  @ApiProperty({ description: 'Stable activity ID to move.' })
  @Transform(({ obj, key }) => obj[key])
  @IsMongoId()
  activityId!: string;

  @ApiProperty({ type: 'integer', minimum: 1, description: 'One-based position in the resulting day activity order; cannot exceed the current number of activities.' })
  @Transform(({ obj, key }) => obj[key])
  @IsInt()
  @Min(1)
  position!: number;
}
