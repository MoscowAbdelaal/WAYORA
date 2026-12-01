import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsMongoId, Min } from 'class-validator';

export class ReorderItineraryActivityDto {
  @ApiProperty({ description: 'Stable ID of the activity to move.' })
  @IsMongoId()
  activityId!: string;

  @ApiProperty({ minimum: 1, description: 'One-based position within the selected itinerary day.' })
  @IsInt()
  @Min(1)
  position!: number;
}
