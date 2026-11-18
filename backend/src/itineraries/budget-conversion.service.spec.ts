import { Model, Types } from 'mongoose';
import { User } from '../modules/auth/schemas/user.schema';
import { BudgetCalculatorService } from './budget-calculator.service';
import { BudgetConversionService } from './budget-conversion.service';
import { ExchangeRatesService } from './exchange-rates.service';

describe('ITN-18 exact conversion arithmetic', () => {
  function source() {
    return new BudgetCalculatorService().summarize(new Date('2026-11-18'), [{ _id: new Types.ObjectId(), cityId: 'cairo', notes: '',
      budgetEntries: [{ _id: new Types.ObjectId(), category: 'Food', amount: Types.Decimal128.fromString('125.50'), currency: 'EGP' }] }]);
  }
  const user = (preferredCurrency: string) => ({ findById: () => ({ select: () => ({ lean: () => ({ exec: async () => ({ preferredCurrency }) }) }) }) }) as unknown as Model<User>;
  it('preserves aggregates beyond the safe integer range exactly for identity conversion without a rate lookup', async () => {
    const summary = source(); const large = '9007199254740993.91';
    for (const bucket of [summary.byCurrency[0], summary.days[0].byCurrency[0]]) { bucket.categories.Food = large; bucket.total = large; }
    const before = JSON.stringify(summary);
    const rates = { supported: async () => new Set(['EGP']), validate: jest.fn(), select: jest.fn() };
    const result = await new BudgetConversionService(rates as unknown as ExchangeRatesService, user('EGP')).convert(summary, 'owner');
    expect(result.conversion.total).toBe(large); expect(result.conversion.rateDate).toBeNull();
    expect(rates.select).not.toHaveBeenCalled(); expect(JSON.stringify(summary)).toBe(before);
  });
  it('uses exact rational scientific-notation rates and half-up bucket rounding', async () => {
    const rates = { supported: async () => new Set(['EGP', 'GBP']), validate: jest.fn(), select: async () => ({
      snapshot: { _id: '2026-11-18', rateDate: '2026-11-18', provider: 'FXRatesAPI', baseCurrency: 'USD', rates: { EGP: '5e1', GBP: '8e-1' } }, cached: true, stale: false, fallbackReason: null,
    }) };
    const result = await new BudgetConversionService(rates as unknown as ExchangeRatesService, user('GBP')).convert(source(), 'owner');
    expect(result.conversion.total).toBe('2.01'); expect(result.conversion.categories.Food).toBe('2.01');
    expect(result.conversion.appliedRates[0]).toMatchObject({ numerator: '8', denominator: '500' });
  });
});
