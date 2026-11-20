import { Body, Controller, Post, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { CreateHotelReservationDto } from './dto/create-hotel-reservation.dto';
import { HotelReservationResponseDto } from './dto/hotel-reservation-response.dto';
import { HotelReservationService } from './hotel-reservation.service';

@ApiTags('Hotel Bookings')
@Controller('hotel-bookings')
export class HotelReservationController {
  constructor(private readonly reservations: HotelReservationService) {}

  @Post()
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({
    summary: 'Hold one or more rooms in one hotel (HTL-16, HTL-18)',
    description:
      'Creates a Pending Payment reservation for the authenticated registered user. The user id is taken from the ' +
      'session. Rooms must belong to the same hotel and share one check-in and check-out. Each room is assigned ' +
      'adults and children aged 0 through 17. The reservation needs at least one adult, and no room may exceed its ' +
      'maximum occupancy. The total is the sum of each room\'s current nightly price multiplied by the nights in the ' +
      'half-open stay. A client total is rejected. All selected rooms are held together for 10 minutes. A conflicting ' +
      'confirmed stay, unexpired hold, block, or gap in availability rejects the whole request. Payment confirmation ' +
      'is separate and must not confirm this record before payment succeeds.',
  })
  @ApiCreatedResponse({ type: HotelReservationResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid dates, room ids, guest counts, occupancy, or a client-supplied total or user id.' })
  @ApiUnauthorizedResponse({ description: 'Authentication is missing or invalid.' })
  @ApiForbiddenResponse({ description: 'Only a registered user may create a reservation.' })
  @ApiNotFoundResponse({ description: 'Hotel not found.' })
  @ApiConflictResponse({ description: 'A selected room is not free for the whole stay, or the hotel is deactivated.' })
  @ApiServiceUnavailableResponse({ description: 'The database, reference data, or platform currency is unavailable.' })
  create(
    @Req() request: AuthenticatedRequest,
    @Body() input: CreateHotelReservationDto,
  ): Promise<HotelReservationResponseDto> {
    return this.reservations.create(request.authUser.id, input);
  }
}
