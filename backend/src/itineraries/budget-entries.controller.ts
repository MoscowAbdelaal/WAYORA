import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../modules/auth/access-token.guard';
import { Authorize } from '../modules/authorization/authorize.decorator';
import { CreateBudgetEntryDto, UpdateBudgetEntryDto, BudgetEntryResponseDto, BudgetEntryListResponseDto } from './dto/budget-entry.dto';
import { BudgetSummaryDto } from './dto/budget-summary.dto';
import { BudgetEntriesService } from './budget-entries.service';

@ApiTags('Itinerary budgets')
@ApiCookieAuth('accessCookie')
@ApiUnauthorizedResponse({ description: 'Authentication required.' })
@ApiNotFoundResponse({ description: 'Itinerary/day/budget missing or not owned.' })
@ApiBadRequestResponse({ description: 'Invalid category, currency, amount or fields.' })
@ApiConflictResponse({ description: 'Concurrent day/budget change; reload and retry.' })
@ApiServiceUnavailableResponse({ description: 'Persistence/reference data unavailable or stored budget sources inconsistent.' })
@Controller()
export class BudgetEntriesController {
  constructor(private readonly budgets: BudgetEntriesService) {}
  @Post('itineraries/:id/days/:dayId/budgets') @Authorize()
  @ApiOperation({ summary: 'Add an owned day budget entry (ITN-14)' })
  @ApiCreatedResponse({ type: BudgetEntryResponseDto })
  create(@Param('id') id: string, @Param('dayId') dayId: string, @Body() input: CreateBudgetEntryDto, @Req() request: AuthenticatedRequest) {
    return this.budgets.create(id, dayId, request.authUser, input);
  }
  @Get('itineraries/:id/days/:dayId/budgets') @Authorize()
  @ApiOperation({ summary: 'List owned day budget entries (ITN-14)' })
  @ApiOkResponse({ type: BudgetEntryListResponseDto, description: '{items:[budget entries]}, including a valid empty list.' })
  list(@Param('id') id: string, @Param('dayId') dayId: string, @Req() request: AuthenticatedRequest) { return this.budgets.list(id, dayId, request.authUser); }
  @Patch('budgets/:id') @Authorize()
  @ApiOperation({ summary: 'Partially edit an owned budget; cannot change owner/day association (ITN-14)' })
  @ApiOkResponse({ type: BudgetEntryResponseDto })
  update(@Param('id') id: string, @Body() input: UpdateBudgetEntryDto, @Req() request: AuthenticatedRequest) { return this.budgets.update(id, request.authUser, input); }
  @Delete('budgets/:id') @Authorize()
  @ApiOperation({ summary: 'Delete an owned budget entry (ITN-14)' })
  @ApiOkResponse({ schema: { example: { deleted: true } } })
  remove(@Param('id') id: string, @Req() request: AuthenticatedRequest) { return this.budgets.remove(id, request.authUser); }
  @Get('itineraries/:id/budget-summary') @Authorize()
  @ApiOperation({ summary: 'Calculate owner-only category/day/itinerary totals by source currency (ITN-14)',
    description: 'Includes each manual budget, activity cost and intercity transport entry once. No FX or combined mixed-currency scalar. Legacy activity costs without currency are explicitly unresolved.' })
  @ApiOkResponse({ type: BudgetSummaryDto })
  summary(@Param('id') id: string, @Req() request: AuthenticatedRequest) { return this.budgets.summary(id, request.authUser); }
}
