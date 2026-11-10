import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FlightResponseDto } from './flight-response.dto';

export class CancellationNotificationSummaryDto {
  @ApiProperty({ example: 45, description: 'Cancellation notifications created for affected booking owners.' })
  sent!: number;

  @ApiProperty({ example: 0, description: 'Notifications that could not be created (the cancellation itself is saved).' })
  failed!: number;

  @ApiPropertyOptional({ example: 'No affected bookings', description: 'Why no notifications were attempted.' })
  skippedReason?: string;
}

export class FlightCancellationResponseDto {
  @ApiProperty({ type: FlightResponseDto, description: 'The flight, now Cancelled.' })
  flight!: FlightResponseDto;

  @ApiProperty({ example: '2026-11-10T12:00:00.000Z' })
  cancelledAt!: string;

  @ApiProperty({ example: 42, description: 'Confirmed bookings changed to Cancelled.' })
  cancelledBookings!: number;

  @ApiProperty({ example: 42, description: 'PAY-03 refund requests (100%), one per cancelled Confirmed booking.' })
  refundsRequested!: number;

  @ApiProperty({ example: 3, description: 'Pending Payment bookings whose seat holds were released (now Expired).' })
  releasedHolds!: number;

  @ApiProperty({ type: CancellationNotificationSummaryDto, description: 'In-app notifications sent after the cancellation was saved.' })
  notifications!: CancellationNotificationSummaryDto;
}
