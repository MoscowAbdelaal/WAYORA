import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../modules/auth/access-token.guard';
import { UserRole } from '../modules/auth/schemas/user.schema';
import { Authorize } from '../modules/authorization/authorize.decorator';
import { CreateItineraryDto } from './dto/create-itinerary.dto';
import { UpdateItineraryDto } from './dto/update-itinerary.dto';
import { ItinerariesService } from './itineraries.service';
import { ListItinerariesQueryDto } from './dto/list-itineraries-query.dto';
import { ItineraryListResponseDto, ItineraryReadResponseDto } from './dto/itinerary-read-response.dto';
import { CreateItineraryDayDto, UpdateItineraryDayDto } from './dto/itinerary-day.dto';
import { ReorderItineraryDayDto } from './dto/reorder-itinerary-day.dto';
import { DeleteItineraryDayDto } from './dto/delete-itinerary-day.dto';

@ApiTags('Itineraries')
@ApiCookieAuth('accessCookie')
@Controller('itineraries')
export class ItinerariesController {
  constructor(private readonly itineraries: ItinerariesService) {}

  @Post(':id/clone')
  @Authorize()
  @ApiOperation({ summary: 'Clone a Public itinerary into a new owned Private itinerary (ITN-21)',
    description: 'Authenticated accounts only. Copies days, activities, original-currency budgets and transport with new IDs and remapped day references. Records source author attribution. GEN-08 image attachments are not copied. No request body.' })
  @ApiCreatedResponse({ type: ItineraryReadResponseDto })
  @ApiUnauthorizedResponse({ description: 'Guests cannot clone.' })
  @ApiNotFoundResponse({ description: 'Missing, Private, deleted or deactivated-author source.' })
  @ApiBadRequestResponse({ description: 'Invalid canonical references in source itinerary.' })
  clone(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.itineraries.clonePublic(id, request.authUser);
  }

  @Delete(':id/days/:dayId')
  @Authorize()
  @ApiOperation({ summary: 'Delete an owned day after explicit confirmation (ITN-07)',
    description: 'Send {"confirm":true}. Removes embedded budgets/activities and affected transport entries atomically; survivor numbers/dates and source-currency budget totals derive from current data (ITN-14).' })
  @ApiOkResponse({ type: ItineraryReadResponseDto, description: 'Updated itinerary; survivor IDs preserved, day count and city summaries refreshed.' })
  @ApiBadRequestResponse({ description: 'Missing or invalid confirmation.' })
  @ApiNotFoundResponse({ description: 'Itinerary/day not found or itinerary not owned.' })
  @ApiConflictResponse({ description: 'Concurrent change: reload and confirm again.' })
  @ApiUnauthorizedResponse({ description: 'Authentication required.' })
  deleteDay(@Param('id') id: string, @Param('dayId') dayId: string,
    @Body() input: DeleteItineraryDayDto, @Req() request: AuthenticatedRequest) {
    return this.itineraries.deleteDay(id, dayId, request.authUser, input);
  }

  @Post(':id/days')
  @Authorize()
  @ApiOperation({ summary: 'Append a day with a canonical city (ITN-05, max 60)' })
  @ApiCreatedResponse({ type: ItineraryReadResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid city, notes, country reference, or maximum day count.' })
  @ApiNotFoundResponse({ description: 'Itinerary not found or not owned.' })
  @ApiUnauthorizedResponse({ description: 'Authentication required.' })
  addDay(@Param('id') id: string, @Body() input: CreateItineraryDayDto, @Req() request: AuthenticatedRequest) {
    return this.itineraries.addDay(id, request.authUser, input);
  }

  // Register the literal reorder route before the dynamic :dayId edit route.
  @Patch(':id/days/reorder')
  @Authorize()
  @ApiOperation({ summary: 'Move an owned itinerary day to a one-based position (ITN-08)',
    description: 'Atomic reorder preserving stable IDs/content. Refreshes numbers, UTC dates and consecutive city groups with exact per-currency budgetSubtotals (ITN-14). No FX conversion.' })
  @ApiOkResponse({ type: ItineraryReadResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid position or request fields.' })
  @ApiNotFoundResponse({ description: 'Itinerary/day missing or itinerary not owned.' })
  @ApiConflictResponse({ description: 'Day sequence changed concurrently; reload and retry.' })
  @ApiUnauthorizedResponse({ description: 'Authentication required.' })
  reorderDay(@Param('id') id: string, @Body() input: ReorderItineraryDayDto, @Req() request: AuthenticatedRequest) {
    return this.itineraries.reorderDay(id, request.authUser, input);
  }

  @Patch(':id/days/:dayId')
  @Authorize()
  @ApiOperation({ summary: 'Edit an owned day city or notes (ITN-05)' })
  @ApiOkResponse({ type: ItineraryReadResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid city/notes or empty update.' })
  @ApiNotFoundResponse({ description: 'Itinerary or day not found, or itinerary not owned.' })
  @ApiUnauthorizedResponse({ description: 'Authentication required.' })
  updateDay(@Param('id') id: string, @Param('dayId') dayId: string, @Body() input: UpdateItineraryDayDto, @Req() request: AuthenticatedRequest) {
    return this.itineraries.updateDay(id, dayId, request.authUser, input);
  }

  @Get()
  @Authorize()
  @ApiOperation({ summary: 'List own itineraries, newest update first (ITN-03)' })
  @ApiOkResponse({ type: ItineraryListResponseDto, description: 'Paginated owner-only summaries with canonical countries and cities.' })
  @ApiUnauthorizedResponse({ description: 'Authentication required.' })
  list(@Query() query: ListItinerariesQueryDto, @Req() request: AuthenticatedRequest) {
    return this.itineraries.list(request.authUser, query);
  }

  @Get(':id')
  @Authorize()
  @ApiOperation({ summary: 'Retrieve full own itinerary details (ITN-03)' })
  @ApiOkResponse({ type: ItineraryReadResponseDto, description: 'Full itinerary with canonical country and city references.' })
  @ApiNotFoundResponse({ description: 'Itinerary not found or not owned by this account.' })
  @ApiUnauthorizedResponse({ description: 'Authentication required.' })
  detail(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.itineraries.detail(id, request.authUser);
  }

  @Post()
  @Authorize(UserRole.RegisteredUser)
  @ApiOperation({ summary: 'Create an itinerary (ITN-01)' })
  @ApiCreatedResponse({ description: 'Itinerary created.' })
  @ApiBadRequestResponse({ description: 'The itinerary fields are invalid.' })
  @ApiForbiddenResponse({ description: 'Only Registered Users can create itineraries.' })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  create(
    @Body() input: CreateItineraryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.itineraries.create(request.authUser, input);
  }

  @Patch(':id')
  @Authorize()
  @ApiOperation({ summary: 'Edit an owned itinerary or change Public/Private visibility (ITN-01, ITN-20)' })
  @ApiOkResponse({ description: 'Itinerary updated.' })
  @ApiBadRequestResponse({
    description: 'The itinerary ID or fields are invalid.',
  })
  @ApiNotFoundResponse({ description: 'Itinerary not found.' })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  update(
    @Param('id') id: string,
    @Body() input: UpdateItineraryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.itineraries.update(id, request.authUser, input);
  }

  @Delete(':id')
  @Authorize()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete an owned itinerary (ITN-01)' })
  @ApiOkResponse({ description: 'Itinerary deleted.' })
  @ApiNotFoundResponse({ description: 'Itinerary not found.' })
  @ApiUnauthorizedResponse({
    description: 'Authentication is missing or invalid.',
  })
  remove(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.itineraries.remove(id, request.authUser);
  }
}
