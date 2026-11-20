import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { StoredItineraryDay, deriveItineraryDays } from './itinerary-days';
import { BUDGET_CATEGORIES, BudgetCategory } from './schemas/budget-entry.schema';

type Amount = { toString(): string } | number | string;
export type BudgetDay = StoredItineraryDay;
export interface BudgetTransport {
  _id: { toString(): string }; dayId: { toString(): string }; amount: Amount; currency: string;
}
export interface BookingBudgetCost {
  dayId: { toString(): string }; bookingType: 'flight' | 'hotel'; amount: string; currency: string;
}
export interface CurrencyTotals {
  currency: string; categories: Record<BudgetCategory, string>; intercityTransport: string; total: string;
}
interface Bucket { categories: Record<BudgetCategory, bigint>; intercityTransport: bigint }
export interface UnresolvedCost { source: 'activity'; id: string; dayId: string; amount: string; reason: 'missing-currency' }

/** Exact source-currency arithmetic. No FX, cached totals, or persisted copies of activity/transport costs. */
@Injectable()
export class BudgetCalculatorService {
  summarize(startDate: Date, days: BudgetDay[], transport: BudgetTransport[] = [], bookings: BookingBudgetCost[] = []) {
    const total = new Map<string, Bucket>();
    const unresolvedCosts: UnresolvedCost[] = [];
    const dayMaps = new Map(days.map((day) => [day._id.toString(), new Map<string, Bucket>()]));
    const add = (dayId: string, currency: string, amount: Amount, category?: BudgetCategory) => {
      const dayMap = dayMaps.get(dayId);
      if (!dayMap || !/^[A-Z]{3}$/.test(currency ?? '')) throw new ServiceUnavailableException('Budget source references are inconsistent');
      const cents = this.cents(amount);
      for (const map of [total, dayMap]) {
        let bucket = map.get(currency);
        if (!bucket) { bucket = { categories: Object.fromEntries(BUDGET_CATEGORIES.map((key) => [key, 0n])) as Bucket['categories'], intercityTransport: 0n }; map.set(currency, bucket); }
        if (category) {
          if (!BUDGET_CATEGORIES.includes(category)) throw new ServiceUnavailableException('Budget category is inconsistent');
          bucket.categories[category] += cents;
        } else bucket.intercityTransport += cents;
      }
    };
    for (const day of days) {
      const dayId = day._id.toString();
      for (const entry of day.budgetEntries ?? []) add(dayId, entry.currency, entry.amount, entry.category);
      for (const activity of day.activities ?? []) {
        if (activity.cost == null) continue;
        if (!activity.costCurrency) {
          unresolvedCosts.push({ source: 'activity', id: activity._id.toString(), dayId,
            amount: this.decimal(this.cents(activity.cost)), reason: 'missing-currency' });
        } else add(dayId, activity.costCurrency, activity.cost, 'Activities');
      }
    }
    for (const entry of transport) add(entry.dayId.toString(), entry.currency, entry.amount);
    for (const entry of bookings) add(entry.dayId.toString(), entry.currency, entry.amount, entry.bookingType === 'hotel' ? 'Accommodation' : undefined);
    return { status: unresolvedCosts.length ? 'incomplete' as const : 'complete' as const,
      byCurrency: this.output(total), unresolvedCosts,
      days: deriveItineraryDays(startDate, days).map((day) => {
        const pending = unresolvedCosts.filter((entry) => entry.dayId === day._id.toString());
        return { dayId: day._id.toString(), dayNumber: day.dayNumber, date: day.date,
          status: pending.length ? 'incomplete' as const : 'complete' as const,
          byCurrency: this.output(dayMaps.get(day._id.toString())!), unresolvedCosts: pending };
      }),
    };
  }
  private cents(amount: Amount): bigint {
    const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(amount.toString());
    if (!match) throw new ServiceUnavailableException('Budget source amount is inconsistent');
    return BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'));
  }
  private decimal(cents: bigint) { return `${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}`; }
  private output(map: Map<string, Bucket>): CurrencyTotals[] {
    return [...map.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([currency, bucket]) => ({ currency,
      categories: Object.fromEntries(BUDGET_CATEGORIES.map((key) => [key, this.decimal(bucket.categories[key])])) as CurrencyTotals['categories'],
      intercityTransport: this.decimal(bucket.intercityTransport),
      total: this.decimal(BUDGET_CATEGORIES.reduce((sum, key) => sum + bucket.categories[key], bucket.intercityTransport)),
    }));
  }
}
