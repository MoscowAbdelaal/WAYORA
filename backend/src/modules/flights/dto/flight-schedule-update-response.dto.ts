import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FlightResponseDto } from './flight-response.dto';

export class ScheduleNotificationSummaryDto {
  @ApiProperty({ example: 3, description: 'Schedule-change notifications created for owners of Confirmed bookings.' })
  sent!: number;

  @ApiProperty({ example: 0, description: 'Notifications that could not be created (the edit itself is saved).' })
  failed!: number;

  @ApiPropertyOptional({
    example: 'Schedule unchanged',
    description: 'Why no notifications were attempted, e.g. unchanged times or no booking integration registered.',
  })
  skippedReason?: string;
}

export class FlightScheduleUpdateResponseDto {
  @ApiProperty({ type: FlightResponseDto })
  flight!: FlightResponseDto;

  @ApiProperty({ type: ScheduleNotificationSummaryDto })
  notifications!: ScheduleNotificationSummaryDto;
}
