import { Body, Controller, Delete, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../modules/auth/access-token.guard';
import { Authorize } from '../modules/authorization/authorize.decorator';
import { CreateItineraryActivityDto, ItineraryActivityResponseDto, UpdateItineraryActivityDto } from './dto/itinerary-activity.dto';
import { ReorderItineraryActivityDto } from './dto/reorder-itinerary-activity.dto';
import { ItineraryActivitiesService } from './itinerary-activities.service';

@ApiTags('Itinerary activities')
@ApiCookieAuth('accessCookie')
@ApiUnauthorizedResponse({ description: 'Authentication required.' })
@ApiNotFoundResponse({ description: 'Itinerary/day/activity missing or not owned.' })
@ApiBadRequestResponse({ description: 'Invalid fields, cost, time, or attraction/city relationship.' })
@ApiConflictResponse({ description: 'Concurrent day change; reload and retry.' })
@Controller()
export class ItineraryActivitiesController {
  constructor(private readonly activities: ItineraryActivitiesService) {}

  @Post('itineraries/:id/days/:dayId/activities')
  @Authorize()
  @ApiOperation({ summary: 'Add a custom or canonical-attraction activity to an owned day (ITN-10)' })
  @ApiCreatedResponse({ type: ItineraryActivityResponseDto })
  @ApiServiceUnavailableResponse({ description: 'Persistence or attraction/currency reference data unavailable; seed currency reference data if empty.' })
  create(@Param('id') id: string, @Param('dayId') dayId: string, @Body() input: CreateItineraryActivityDto, @Req() request: AuthenticatedRequest) {
    return this.activities.create(id, dayId, request.authUser, input);
  }

  @Patch('activities/:id')
  @Authorize()
  @ApiOperation({ summary: 'Edit an owned activity; null clears time, cost or attraction link (ITN-10)' })
  @ApiOkResponse({ type: ItineraryActivityResponseDto })
  @ApiServiceUnavailableResponse({ description: 'Persistence or attraction/currency reference data unavailable; seed currency reference data if empty.' })
  update(@Param('id') id: string, @Body() input: UpdateItineraryActivityDto, @Req() request: AuthenticatedRequest) {
    return this.activities.update(id, request.authUser, input);
  }

  @Patch('itineraries/:id/activities/reorder')
  @Authorize()
  @ApiOperation({ summary: 'Move an activity to a one-based position within an owned itinerary day (ITN-10)' })
  @ApiOkResponse({ description: 'The day activity IDs in their updated order.' })
  @ApiBadRequestResponse({ description: 'Invalid day/activity IDs or position.' })
  @ApiNotFoundResponse({ description: 'Itinerary, day, or activity not found or not owned.' })
  @ApiConflictResponse({ description: 'Activity order changed concurrently; reload and retry.' })
  reorder(@Param('id') id: string, @Body() input: ReorderItineraryActivityDto, @Req() request: AuthenticatedRequest) {
    return this.activities.reorder(id, request.authUser, input);
  }

  @Delete('activities/:id')
  @Authorize()
  @ApiOperation({ summary: 'Delete an owned activity (ITN-10)' })
  @ApiOkResponse({ schema: { type: 'object', properties: { deleted: { type: 'boolean', example: true } } } })
  remove(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.activities.remove(id, request.authUser);
  }
}
