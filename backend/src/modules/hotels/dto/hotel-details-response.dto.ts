import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { HotelResponseDto } from './hotel-response.dto';

export class HotelCancellationTierResponseDto {
  @ApiProperty({ example: 7, description: 'This tier applies when at least this many days remain before check-in.' })
  daysBeforeCheckIn!: number;

  @ApiProperty({ example: 50, description: 'Refund percentage from 0 to 100.' })
  refundPercentage!: number;
}

export class HotelCancellationPolicyResponseDto {
  @ApiProperty({ example: false, description: 'False until the hotel saves a policy (HTL-10).' })
  configured!: boolean;

  @ApiProperty({ type: [HotelCancellationTierResponseDto] })
  tiers!: HotelCancellationTierResponseDto[];
}

export class HotelReviewReplyItemDto {
  @ApiProperty({ example: 'Thank you for staying with us' })
  text!: string;

  @ApiProperty({ example: '2026-11-21T10:00:00.000Z' })
  createdAt!: string;
}

export class HotelReviewItemResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Deleted user', description: 'The author name, or Deleted user when the account has been deactivated.' })
  authorName!: string;

  @ApiProperty({ example: 4, minimum: 1, maximum: 5 })
  rating!: number;

  @ApiProperty()
  text!: string;

  @ApiProperty({ example: '2026-11-01T10:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({ type: HotelReviewReplyItemDto, nullable: true, description: 'Null until the assigned hotel moderator replies (HTL-26).' })
  reply!: HotelReviewReplyItemDto | null;
}

export class AvailableRoomResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Room 101' })
  name!: string;

  @ApiPropertyOptional({ example: 'Double' })
  type?: string;

  @ApiPropertyOptional({ example: 2 })
  beds?: number;

  @ApiPropertyOptional({ example: 2 })
  maxOccupancy?: number;

  @ApiPropertyOptional({ example: 180000, description: 'Per-night price in minor currency units, when the room module provides it.' })
  price?: number;

  @ApiPropertyOptional({ example: 'EGP' })
  currency?: string;
}

export class RoomAvailabilityResponseDto {
  @ApiProperty({
    enum: ['dates-required', 'unavailable', 'ready'],
    description:
      'dates-required: no stay dates were sent. unavailable: dates were sent but room management is not connected. ready: rooms are the ones free for the whole stay.',
  })
  status!: 'dates-required' | 'unavailable' | 'ready';

  @ApiPropertyOptional({ example: '2026-12-01' })
  checkIn?: string;

  @ApiPropertyOptional({ example: '2026-12-05' })
  checkOut?: string;

  @ApiPropertyOptional({ type: [AvailableRoomResponseDto] })
  rooms?: AvailableRoomResponseDto[];
}

export class HotelDetailsResponseDto extends HotelResponseDto {
  @ApiProperty({ example: '15:00', nullable: true, type: String })
  checkInTime!: string | null;

  @ApiProperty({ example: '11:00', nullable: true, type: String })
  checkOutTime!: string | null;

  @ApiProperty({ type: HotelCancellationPolicyResponseDto })
  cancellationPolicy!: HotelCancellationPolicyResponseDto;

  @ApiProperty({ example: 4.5, nullable: true, type: Number, description: 'Null when the hotel has no reviews.' })
  averageRating!: number | null;

  @ApiProperty({ example: 2 })
  reviewCount!: number;

  @ApiProperty({ type: [HotelReviewItemResponseDto], description: 'Newest reviews, capped for this page.' })
  reviews!: HotelReviewItemResponseDto[];

  @ApiProperty({ type: RoomAvailabilityResponseDto })
  roomAvailability!: RoomAvailabilityResponseDto;
}
