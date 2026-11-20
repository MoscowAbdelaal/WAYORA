import { Controller, Get, Param, Req } from '@nestjs/common';
import { ApiBadRequestResponse, ApiCookieAuth, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../modules/auth/access-token.guard';
import { Authorize } from '../modules/authorization/authorize.decorator';
import { BudgetEntriesService } from './budget-entries.service';
import { BudgetConversionService } from './budget-conversion.service';
import { ConvertedBudgetSummaryDto } from './dto/budget-conversion.dto';

@ApiTags('Itinerary budgets')
@ApiCookieAuth('accessCookie')
@Controller('itineraries/:id/budget-summary/converted')
export class BudgetConversionController {
  constructor(private readonly budgets: BudgetEntriesService, private readonly conversion: BudgetConversionService) {}
  @Get() @Authorize()
  @ApiOperation({ summary: 'Convert own budget into profile preferredCurrency using cached daily FX rates (ITN-18)',
    description: 'Preserves source summary. Returns conversion totals/days, rateDate, snapshotId, provider/base quotes and exact applied pair ratios. Failed refreshes use the newest complete cached snapshot; no invented foreign rates. No booking-price conversion.' })
  @ApiOkResponse({ type: ConvertedBudgetSummaryDto, description: 'Unchanged source summary plus conversion; exact decimal-string amounts. Incomplete legacy sources remain unresolved.' })
  @ApiBadRequestResponse({ description: 'Missing/unsupported preferred currency or unsupported source currency.' })
  @ApiUnauthorizedResponse({ description: 'Authentication required.' })
  @ApiNotFoundResponse({ description: 'Itinerary missing/not owned or user profile missing.' })
  @ApiServiceUnavailableResponse({ description: 'No complete cached rates, refresh in progress, or persistence/reference data unavailable.' })
  async convert(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    // Ownership must succeed before looking up profile information or fetching rates.
    const source = await this.budgets.summary(id, request.authUser);
    return this.conversion.convert(source, request.authUser.id);
  }
}
