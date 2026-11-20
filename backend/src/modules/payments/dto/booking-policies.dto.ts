import { ApiProperty } from '@nestjs/swagger';
import { Equals, IsString, Matches } from 'class-validator';
import { ExtraBaggageRulesResponseDto } from '../../airlines/dto/baggage-policy-response.dto';
import { CancellationPolicyResponseDto } from '../../airlines/dto/cancellation-policy-response.dto';
import { HotelPoliciesResponseDto } from '../../hotels/dto/hotel-cancellation-policy.dto';

export enum PolicyBookingType {
  Flight = 'flight',
  Hotel = 'hotel',
}

export class AcceptBookingPoliciesDto {
  @ApiProperty({
    type: Boolean,
    enum: [true],
    description: 'Explicit confirmation from the booking owner.',
  })
  @Equals(true, { message: 'accepted must be the JSON boolean true' })
  accepted!: unknown;

  @ApiProperty({
    description:
      'The revision returned when the booking owner reviewed the policies.',
  })
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  revision!: string;
}

class BookingPolicyReviewDto {
  @ApiProperty()
  bookingId!: string;

  @ApiProperty({
    description: 'Revision of the exact policies presented for this booking.',
  })
  revision!: string;
}

class FlightBaggagePolicyDto extends ExtraBaggageRulesResponseDto {
  @ApiProperty({
    description: 'Free checked bags per passenger in the selected cabin.',
  })
  freeBaggageAllowance!: number;
}

export class FlightSegmentPolicyDto {
  @ApiProperty({ enum: ['outbound', 'return'] })
  direction!: 'outbound' | 'return';

  @ApiProperty()
  flightNumber!: string;

  @ApiProperty()
  airlineName!: string;

  @ApiProperty({ type: CancellationPolicyResponseDto })
  cancellationPolicy!: CancellationPolicyResponseDto;

  @ApiProperty({ type: FlightBaggagePolicyDto })
  baggagePolicy!: FlightBaggagePolicyDto;
}

export class FlightBookingPolicyReviewDto extends BookingPolicyReviewDto {
  @ApiProperty({ enum: [PolicyBookingType.Flight] })
  bookingType!: PolicyBookingType.Flight;

  @ApiProperty({ type: [FlightSegmentPolicyDto] })
  segments!: FlightSegmentPolicyDto[];
}

export class HotelBookingPolicyReviewDto extends BookingPolicyReviewDto {
  @ApiProperty({ enum: [PolicyBookingType.Hotel] })
  bookingType!: PolicyBookingType.Hotel;

  @ApiProperty()
  hotelId!: string;

  @ApiProperty()
  hotelName!: string;

  @ApiProperty({ type: HotelPoliciesResponseDto })
  policies!: HotelPoliciesResponseDto;
}

export type BookingPolicyReview =
  FlightBookingPolicyReviewDto | HotelBookingPolicyReviewDto;
export type BookingPolicySnapshot =
  | Omit<FlightBookingPolicyReviewDto, keyof BookingPolicyReviewDto>
  | Omit<HotelBookingPolicyReviewDto, keyof BookingPolicyReviewDto>;

export class PolicyAcceptanceReceiptDto extends BookingPolicyReviewDto {
  @ApiProperty({ enum: PolicyBookingType })
  bookingType!: PolicyBookingType;

  @ApiProperty({ format: 'date-time' })
  acceptedAt!: string;
}
