import { Body, Controller, Delete, Get, Param, Post, Req } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Authorize } from '../modules/authorization/authorize.decorator';
import type { AuthenticatedRequest } from '../modules/auth/access-token.guard';
import { CreateItineraryBookingLinkDto, ItineraryBookingLinkListDto, ItineraryBookingLinkResponseDto } from './dto/itinerary-booking-link.dto';
import { ItineraryBookingsService } from './itinerary-bookings.service';

@ApiTags('Itinerary booking links')
@ApiCookieAuth('accessCookie')
@Controller('itineraries/:id/bookings')
@ApiUnauthorizedResponse({ description: 'Authentication required.' })
@ApiNotFoundResponse({ description: 'Itinerary/day/link/booking missing or not owned.' })
@ApiServiceUnavailableResponse({ description: 'Persistence or authoritative booking currency/amount is unavailable/inconsistent.' })
export class ItineraryBookingsController {
  constructor(private readonly bookings: ItineraryBookingsService) {}
  @Post() @Authorize()
  @ApiOperation({ summary: 'Link an owned Confirmed/Completed booking to an owned itinerary day (ITN-27)',
    description: 'Reference only; full total counted once per itinerary on the selected day. Hotel: Accommodation. Flight: intercityTransport. Current eligibility/totals are resolved on read; cancelled/expired/pending records do not contribute. No booking/payment record is copied or changed.' })
  @ApiCreatedResponse({ type: ItineraryBookingLinkResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid bookingType, dayId, bookingId or injected fields.' })
  @ApiConflictResponse({ description: 'Ineligible status, duplicate booking or concurrent day/itinerary change.' })
  create(@Param('id') id: string, @Body() input: CreateItineraryBookingLinkDto, @Req() req: AuthenticatedRequest) { return this.bookings.create(id, req.authUser, input); }
  @Get() @Authorize()
  @ApiOperation({ summary: 'List own itinerary booking references; listing does not grant booking rights' })
  @ApiOkResponse({ type: ItineraryBookingLinkListDto })
  list(@Param('id') id: string, @Req() req: AuthenticatedRequest) { return this.bookings.list(id, req.authUser); }
  @Delete(':linkId') @Authorize()
  @ApiOperation({ summary: 'Remove an owned itinerary link without cancelling/refunding the booking' })
  @ApiOkResponse({ schema: { example: { deleted: true } } })
  remove(@Param('id') id: string, @Param('linkId') linkId: string, @Req() req: AuthenticatedRequest) { return this.bookings.remove(id, linkId, req.authUser); }
}
