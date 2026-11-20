import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

const RATING_MESSAGE = 'rating must be a whole number from 1 to 5';

export class CreateHotelReviewDto {
  @ApiProperty({ example: 5, minimum: 1, maximum: 5, description: 'Whole-number rating from 1 to 5.' })
  @IsInt({ message: RATING_MESSAGE })
  @Min(1, { message: RATING_MESSAGE })
  @Max(5, { message: RATING_MESSAGE })
  rating!: number;

  @ApiPropertyOptional({ example: 'Quiet and clean', maxLength: 1000, description: 'Optional review, at most 1000 characters.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'A review can be at most 1000 characters' })
  text?: string;
}

export class UpdateHotelReviewDto {
  @ApiPropertyOptional({ example: 4, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt({ message: RATING_MESSAGE })
  @Min(1, { message: RATING_MESSAGE })
  @Max(5, { message: RATING_MESSAGE })
  rating?: number;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'A review can be at most 1000 characters' })
  text?: string;
}

export class HotelReviewResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  reservationId!: string;

  @ApiProperty()
  hotelId!: string;

  @ApiProperty({ example: 5, minimum: 1, maximum: 5 })
  rating!: number;

  @ApiProperty({ example: 'Quiet and clean', description: 'Empty when the guest submitted a rating only.' })
  text!: string;

  @ApiProperty({ example: '2026-11-20T12:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({ example: '2026-11-20T12:00:00.000Z' })
  updatedAt!: string;
}

export class DeleteHotelReviewResponseDto {
  @ApiProperty({ example: true })
  deleted!: true;
}

export class ReplyToHotelReviewDto {
  @ApiProperty({ example: 'Thank you for staying with us', maxLength: 1000, description: 'Required reply, at most 1000 characters.' })
  @IsString()
  @IsNotEmpty({ message: 'A reply is required' })
  @MaxLength(1000, { message: 'A reply can be at most 1000 characters' })
  text!: string;
}

export class HotelReviewReplyResponseDto {
  @ApiProperty({ description: 'The review this reply belongs to.' })
  reviewId!: string;

  @ApiProperty({ example: 'Thank you for staying with us' })
  text!: string;

  @ApiProperty({ example: '2026-11-21T10:00:00.000Z' })
  createdAt!: string;
}
