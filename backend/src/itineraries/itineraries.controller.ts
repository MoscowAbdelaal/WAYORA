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
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../modules/auth/access-token.guard';
import { Authorize } from '../modules/authorization/authorize.decorator';
import { CreateItineraryDto } from './dto/create-itinerary.dto';
import { UpdateItineraryDto } from './dto/update-itinerary.dto';
import { ItinerariesService } from './itineraries.service';
import { ListItinerariesQueryDto } from './dto/list-itineraries-query.dto';
import { ItineraryListResponseDto, ItineraryReadResponseDto } from './dto/itinerary-read-response.dto';

@ApiTags('Itineraries')
@ApiCookieAuth('accessCookie')
@Controller('itineraries')
export class ItinerariesController {
  constructor(private readonly itineraries: ItinerariesService) {}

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
  @Authorize()
  @ApiOperation({ summary: 'Create an itinerary (ITN-01)' })
  @ApiCreatedResponse({ description: 'Itinerary created.' })
  @ApiBadRequestResponse({ description: 'The itinerary fields are invalid.' })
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
