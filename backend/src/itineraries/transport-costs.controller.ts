import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../modules/auth/access-token.guard';
import { Authorize } from '../modules/authorization/authorize.decorator';
import { CreateTransportCostDto, TransportCostResponseDto, UpdateTransportCostDto } from './dto/transport-cost.dto';
import { TransportCostsService } from './transport-costs.service';

@ApiTags('Itinerary transport costs')
@ApiCookieAuth('accessCookie')
@ApiUnauthorizedResponse({ description: 'Authentication required.' })
@ApiNotFoundResponse({ description: 'Itinerary/entry missing or not owned.' })
@ApiBadRequestResponse({ description: 'Invalid fields, amount, currency, city/country reference or day association.' })
@ApiConflictResponse({ description: 'Concurrent change; reload and retry.' })
@ApiServiceUnavailableResponse({ description: 'Persistence or reference data unavailable.' })
@Controller()
export class TransportCostsController {
  constructor(private readonly costs: TransportCostsService) {}
  @Post('itineraries/:id/transport-costs') @Authorize()
  @ApiOperation({ summary: 'Add an owned itinerary transport cost (ITN-16)' })
  @ApiCreatedResponse({ type: TransportCostResponseDto })
  create(@Param('id') id: string, @Body() input: CreateTransportCostDto, @Req() request: AuthenticatedRequest) {
    return this.costs.create(id, request.authUser, input);
  }
  @Get('itineraries/:id/transport-costs') @Authorize()
  @ApiOperation({ summary: 'List own itinerary transport entries with original amounts/currencies (ITN-16)' })
  @ApiOkResponse({ description: '{items:[transport entries]}, or {items:[]} when empty.' })
  list(@Param('id') id: string, @Req() request: AuthenticatedRequest) { return this.costs.list(id, request.authUser); }
  @Patch('transport-costs/:id') @Authorize()
  @ApiOperation({ summary: 'Edit an owned transport entry; day changes stay within its itinerary (ITN-16)' })
  @ApiOkResponse({ type: TransportCostResponseDto })
  update(@Param('id') id: string, @Body() input: UpdateTransportCostDto, @Req() request: AuthenticatedRequest) {
    return this.costs.update(id, request.authUser, input);
  }
  @Delete('transport-costs/:id') @Authorize()
  @ApiOperation({ summary: 'Delete an owned transport entry (ITN-16)' })
  @ApiOkResponse({ schema: { example: { deleted: true } } })
  remove(@Param('id') id: string, @Req() request: AuthenticatedRequest) { return this.costs.remove(id, request.authUser); }
}
