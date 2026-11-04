import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { NotificationCategory, NotificationType } from '../notification.constants';

export class CreateNotificationDto {
  @ApiProperty({ enum: NotificationType, example: NotificationType.BookingConfirmation })
  @IsEnum(NotificationType)
  type!: NotificationType;

  @ApiProperty({ enum: NotificationCategory, example: NotificationCategory.Booking })
  @IsEnum(NotificationCategory)
  category!: NotificationCategory;

  @ApiProperty({ example: 'Booking confirmed' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string;

  @ApiProperty({ example: 'Your flight booking WY-1234 has been confirmed.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  message!: string;

  @ApiPropertyOptional({ example: 'flight-event-123' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  eventId?: string;

  @ApiPropertyOptional({ example: 'booking-123' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  bookingId?: string;
}
