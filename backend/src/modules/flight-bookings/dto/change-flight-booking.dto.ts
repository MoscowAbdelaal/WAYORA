import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsMongoId, IsOptional } from 'class-validator';
import { FlightBookingSegmentDirection } from './select-seat.dto';

export class ChangeFlightBookingDto {
  @ApiProperty({ description: 'Replacement flight ID on the same route.' })
  @IsMongoId()
  replacementFlightId!: string;

  @ApiProperty({ description: 'Cabin ID on the replacement flight; its category must match the original.' })
  @IsMongoId()
  replacementCabinId!: string;

  @ApiPropertyOptional({ enum: FlightBookingSegmentDirection, default: FlightBookingSegmentDirection.Outbound, description: 'Booking segment to change. Defaults to outbound for backward compatibility.' })
  @IsOptional()
  @IsEnum(FlightBookingSegmentDirection)
  direction?: FlightBookingSegmentDirection;
}
