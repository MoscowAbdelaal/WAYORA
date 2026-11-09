import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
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

@ApiTags('Itineraries')
@ApiCookieAuth('accessCookie')
@Controller('itineraries')
export class ItinerariesController {
  constructor(private readonly itineraries: ItinerariesService) {}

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
  @ApiOperation({ summary: 'Edit an owned itinerary (ITN-01)' })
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
