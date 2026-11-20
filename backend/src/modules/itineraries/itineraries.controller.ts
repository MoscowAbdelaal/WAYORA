import { Body, Controller, Get, Param, Post, Put, Query, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { CreateItineraryDto } from './dto/create-itinerary.dto';
import { ItineraryResponseDto } from './dto/itinerary-response.dto';
import { SearchItinerariesQueryDto } from './dto/search-itineraries-query.dto';
import { UpdateItineraryDto } from './dto/update-itinerary.dto';
import { ItinerariesService } from './itineraries.service';

@ApiTags('Itineraries')
@Controller('itineraries')
export class ItinerariesController {
  constructor(private readonly itineraries: ItinerariesService) {}

  @Get('public/search')
  @ApiOperation({ summary: 'Search public itineraries (ITN-21)' })
  @ApiOkResponse({ description: 'Paginated public itineraries; empty searches return itineraries: [] with pagination metadata.' })
  searchPublic(@Query() query: SearchItinerariesQueryDto) { return this.itineraries.searchPublic(query); }

  @Get('me')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'List the authenticated user itineraries' })
  @ApiOkResponse({ type: [ItineraryResponseDto] })
  listMine(@Req() request: AuthenticatedRequest) { return this.itineraries.listMine(request.authUser); }

  @Post()
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Create a personal itinerary; private by default' })
  @ApiCreatedResponse({ type: ItineraryResponseDto })
  create(@Body() input: CreateItineraryDto, @Req() request: AuthenticatedRequest) { return this.itineraries.create(request.authUser, input); }

  @Post(':id/clone')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Clone a public itinerary into the authenticated user private collection' })
  @ApiCreatedResponse({ type: ItineraryResponseDto })
  @ApiNotFoundResponse({ description: 'Public itinerary not found.' })
  clone(@Param('id') id: string, @Req() request: AuthenticatedRequest) { return this.itineraries.clonePublic(request.authUser, id); }

  @Put(':id')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'Update an itinerary owned by the authenticated user' })
  @ApiOkResponse({ type: ItineraryResponseDto })
  update(@Param('id') id: string, @Body() input: UpdateItineraryDto, @Req() request: AuthenticatedRequest) { return this.itineraries.update(request.authUser, id, input); }

  @Get('me/:id')
  @Authorize(UserRole.RegisteredUser)
  @ApiCookieAuth('accessCookie')
  @ApiOperation({ summary: 'View an itinerary owned by the authenticated user' })
  @ApiOkResponse({ type: ItineraryResponseDto })
  @ApiNotFoundResponse({ description: 'Itinerary not found or not owned by this user.' })
  findMineById(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.itineraries.findById(id, request.authUser);
  }

  @Get(':id')
  @ApiOperation({ summary: 'View a public itinerary' })
  @ApiOkResponse({ type: ItineraryResponseDto })
  @ApiNotFoundResponse({ description: 'Public itinerary not found.' })
  findById(@Param('id') id: string) {
    return this.itineraries.findById(id);
  }
}
