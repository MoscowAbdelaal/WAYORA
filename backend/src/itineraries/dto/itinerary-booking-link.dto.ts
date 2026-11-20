import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsMongoId } from 'class-validator';
import type { ItineraryBookingType } from '../schemas/itinerary-booking-link.schema';

export class CreateItineraryBookingLinkDto {
  @ApiProperty({ description: 'Existing day in this owned itinerary.' }) @IsMongoId() dayId!: string;
  @ApiProperty({ enum: ['flight', 'hotel'] }) @IsIn(['flight', 'hotel']) bookingType!: ItineraryBookingType;
  @ApiProperty({ description: 'Owned Confirmed/Completed booking ID, not the flight/hotel inventory ID.' }) @IsMongoId() bookingId!: string;
}
export class ItineraryBookingLinkResponseDto {
  @ApiProperty() _id!: string;
  @ApiProperty() dayId!: string;
  @ApiProperty({ enum: ['flight', 'hotel'] }) bookingType!: ItineraryBookingType;
  @ApiProperty() bookingId!: string;
}
export class ItineraryBookingLinkListDto {
  @ApiProperty({ type: [ItineraryBookingLinkResponseDto] }) items!: ItineraryBookingLinkResponseDto[];
}
