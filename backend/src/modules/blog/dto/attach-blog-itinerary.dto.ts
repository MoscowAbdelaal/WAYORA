import { Transform } from 'class-transformer';
import { IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class AttachBlogItineraryDto {
  @ApiProperty({
    description: 'ID of the owned itinerary to attach to the blog post.',
    example: '65f1a2b3c4d5e6f7a8b9c0d1',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  itineraryId!: string;
}

export class BlogPostItinerarySummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: [String] }) countries!: string[];
  @ApiProperty() startDate!: Date;
  @ApiProperty({ minimum: 0 }) numberOfDays!: number;
  @ApiProperty({ enum: ['Private', 'Public'] })
  visibility!: 'Private' | 'Public';
}
