import { Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { groupConsecutiveItineraryDays, StoredItineraryDay } from './itinerary-days';
import { BookingBudgetCost, BudgetCalculatorService, BudgetTransport } from './budget-calculator.service';

/** Derived visits only: canonical city IDs are resolved by the shared reference layer. */
@Injectable()
export class ItineraryCityGroupingService {
  constructor(@Optional() private readonly calculator: BudgetCalculatorService = new BudgetCalculatorService()) {}
  summarize(startDate: Date, days: StoredItineraryDay[], transport: BudgetTransport[] = [], bookings: BookingBudgetCost[] = []) {
    if (days.some((day) => typeof day.cityId !== 'string' || !day.cityId.trim())) {
      throw new ServiceUnavailableException('Itinerary day city reference is missing; repair reference data');
    }
    return groupConsecutiveItineraryDays(startDate, days).map((group) => {
      const ids = new Set(group.dayIds.map((id) => id.toString()));
      const totals = this.calculator.summarize(new Date(group.startDate), days.filter((day) => ids.has(day._id.toString())),
        transport.filter((entry) => ids.has(entry.dayId.toString())), bookings.filter((entry) => ids.has(entry.dayId.toString())));
      return { ...group,
        // Deprecated scalar is never used to mix currencies. Exact subtotals live in budgetSubtotals.
        budgetSubtotal: null, budgetSubtotals: totals.byCurrency, budgetStatus: totals.status, unresolvedCosts: totals.unresolvedCosts };
    });
  }
}
