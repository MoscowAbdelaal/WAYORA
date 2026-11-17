import { Types } from 'mongoose';
import { BudgetCalculatorService } from './budget-calculator.service';
import { ItineraryCityGroupingService } from './itinerary-city-grouping.service';
import type { StoredItineraryDay } from './itinerary-days';
import type { BudgetCategory } from './schemas/budget-entry.schema';

const decimal = (value: string) => Types.Decimal128.fromString(value);
const budget = (category: BudgetCategory, amount: string, currency = 'EGP') => ({ _id: new Types.ObjectId(), category, amount: decimal(amount), currency });
const day = (cityId = 'cairo'): StoredItineraryDay => ({ _id: new Types.ObjectId(), cityId, notes: '', activities: [], budgetEntries: [] });

describe('BudgetCalculatorService (ITN-14)', () => {
  const calculator = new BudgetCalculatorService(), start = new Date('2028-02-28');
  it('adds 0.10 + 0.20 exactly without mutation or accumulated/double-counted totals', () => {
    const item = day(); item.budgetEntries = [budget('Food', '0.10'), budget('Food', '0.20')];
    const before = JSON.stringify(item);
    const first = calculator.summarize(start, [item]);
    expect(first.byCurrency[0].total).toBe('0.30'); expect(first.byCurrency[0].categories.Food).toBe('0.30');
    expect(calculator.summarize(start, [item])).toEqual(first); expect(JSON.stringify(item)).toBe(before);
  });
  it('counts manual categories, activity costs and intercity transport exactly once in distinct buckets', () => {
    const item = day(); item.budgetEntries = [budget('Food', '10'), budget('Accommodation', '20'), budget('In-city Transport', '3'), budget('Activities', '4')];
    item.activities = [{ _id: new Types.ObjectId(), name: 'Visit', description: '', cost: decimal('5'), costCurrency: 'EGP' }];
    const result = calculator.summarize(start, [item], [{ _id: new Types.ObjectId(), dayId: item._id, amount: decimal('6'), currency: 'EGP' }]);
    expect(result.byCurrency[0]).toEqual({ currency: 'EGP', categories: { Food: '10.00', Accommodation: '20.00', 'In-city Transport': '3.00', Activities: '9.00' }, intercityTransport: '6.00', total: '48.00' });
    expect(result.days[0].byCurrency).toEqual(result.byCurrency);
  });
  it('separates currencies, retains explicit zero and returns valid empty summaries', () => {
    const item = day(); item.budgetEntries = [budget('Food', '0', 'EGP'), budget('Food', '2', 'GBP')];
    expect(calculator.summarize(start, [item]).byCurrency.map((entry) => [entry.currency, entry.total])).toEqual([['EGP', '0.00'], ['GBP', '2.00']]);
    expect(calculator.summarize(start, [])).toEqual({ status: 'complete', byCurrency: [], days: [], unresolvedCosts: [] });
  });
  it('reports legacy currency-less activity costs as unresolved, without assigning a guessed currency', () => {
    const item = day(); item.activities = [{ _id: new Types.ObjectId(), name: 'Legacy', description: '', cost: decimal('7.50') }];
    const result = calculator.summarize(start, [item]);
    expect(result.status).toBe('incomplete'); expect(result.byCurrency).toEqual([]);
    expect(result.unresolvedCosts[0]).toMatchObject({ source: 'activity', dayId: item._id.toString(), amount: '7.50', reason: 'missing-currency' });
    expect(result.days[0].status).toBe('incomplete');
  });
  it('reconciles day numbers/dates after reorder and rejects corrupt source data', () => {
    const first = day(), second = day();
    expect(calculator.summarize(start, [second, first]).days.map((entry) => [entry.dayId, entry.dayNumber, entry.date])).toEqual([
      [second._id.toString(), 1, '2028-02-28'], [first._id.toString(), 2, '2028-02-29'],
    ]);
    first.budgetEntries = [budget('Food', '-1')];
    expect(() => calculator.summarize(start, [first])).toThrow('amount is inconsistent');
    expect(() => calculator.summarize(start, [], [{ _id: new Types.ObjectId(), dayId: first._id, amount: decimal('1'), currency: 'EGP' }])).toThrow('references are inconsistent');
  });
  it('calculates consecutive-city group subtotals from member days and their assigned transport only', () => {
    const a = day('cairo'), b = day('cairo'), c = day('london'), d = day('cairo');
    for (const item of [a, b, c, d]) item.budgetEntries = [budget('Food', '1')];
    const transport = [{ _id: new Types.ObjectId(), dayId: b._id, amount: decimal('5'), currency: 'EGP' }];
    const groups = new ItineraryCityGroupingService().summarize(start, [a, b, c, d], transport);
    expect(groups.map((group) => group.budgetSubtotals[0].total)).toEqual(['7.00', '1.00', '1.00']);
    expect(groups.every((group) => group.budgetStatus === 'complete')).toBe(true);
  });
});
