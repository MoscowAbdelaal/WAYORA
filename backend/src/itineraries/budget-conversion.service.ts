import { BadRequestException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User } from '../modules/auth/schemas/user.schema';
import { BUDGET_CATEGORIES } from './schemas/budget-entry.schema';
import { BudgetCalculatorService } from './budget-calculator.service';
import { ExchangeRatesService } from './exchange-rates.service';

type Summary = ReturnType<BudgetCalculatorService['summarize']>;
/** All rounding is half-up at each day/source-currency/category bucket; aggregates sum those rounded buckets. */
@Injectable()
export class BudgetConversionService {
  constructor(private readonly rates: ExchangeRatesService,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>) {}
  async convert(source: Summary, userId: string) {
    if (!this.users) throw new ServiceUnavailableException('User profile persistence is unavailable');
    const user = await this.users.findById(userId).select('preferredCurrency').lean().exec();
    if (!user) throw new NotFoundException('User profile not found');
    const target = user.preferredCurrency?.trim().toUpperCase();
    if (!target) throw new BadRequestException('Set a supported preferredCurrency in your profile');
    const supported = await this.rates.supported(); this.rates.validate(target, supported);
    const sources = [...new Set(source.byCurrency.map((item) => item.currency))].sort();
    sources.forEach((code) => this.rates.validate(code, supported));
    const foreign = sources.filter((code) => code !== target);
    const selected = foreign.length ? await this.rates.select([...new Set([...foreign, target])], supported) : null;
    const snapshot = selected?.snapshot;
    const appliedRates = sources.map((currency) => {
      const identity = currency === target;
      const sourceRate = identity ? '1' : snapshot!.rates![currency], targetRate = identity ? '1' : snapshot!.rates![target];
      const a = this.fraction(sourceRate), b = this.fraction(targetRate);
      return { sourceCurrency: currency, targetCurrency: target, sourceBaseRate: sourceRate, targetBaseRate: targetRate,
        numerator: (b.n * a.d).toString(), denominator: (b.d * a.n).toString(),
        rateDate: identity ? null : snapshot!.rateDate!, kind: identity ? 'identity' : 'cached-provider' };
    });
    const pairMap = new Map(appliedRates.map((pair) => [pair.sourceCurrency, pair]));
    const blank = () => ({ categories: Object.fromEntries(BUDGET_CATEGORIES.map((key) => [key, 0n])) as Record<typeof BUDGET_CATEGORIES[number], bigint>, intercityTransport: 0n });
    const sum = blank();
    const format = (value: ReturnType<typeof blank>) => ({ categories: Object.fromEntries(BUDGET_CATEGORIES.map((key) => [key, this.decimal(value.categories[key])])),
      intercityTransport: this.decimal(value.intercityTransport), total: this.decimal(BUDGET_CATEGORIES.reduce((amount, key) => amount + value.categories[key], value.intercityTransport)) });
    const convert = (amount: string, currency: string) => {
      const pair = pairMap.get(currency)!;
      const n = this.cents(amount) * BigInt(pair.numerator), d = BigInt(pair.denominator);
      return (n * 2n + d) / (2n * d);
    };
    const days = source.days.map((day) => {
      const total = blank();
      for (const bucket of day.byCurrency) {
        for (const key of BUDGET_CATEGORIES) { const amount = convert(bucket.categories[key], bucket.currency); total.categories[key] += amount; sum.categories[key] += amount; }
        const amount = convert(bucket.intercityTransport, bucket.currency); total.intercityTransport += amount; sum.intercityTransport += amount;
      }
      return { dayId: day.dayId, dayNumber: day.dayNumber, date: day.date, status: day.status, ...format(total) };
    });
    return { ...source, conversion: { targetCurrency: target, status: source.status,
      ...format(sum), days, appliedRates, rateDate: snapshot?.rateDate ?? null,
      snapshotId: snapshot?._id ?? null, provider: snapshot?.provider ?? null, baseCurrency: snapshot?.baseCurrency ?? null,
      fetchedAt: snapshot?.fetchedAt ?? null, providerDate: snapshot?.providerDate ?? null,
      cached: selected?.cached ?? false, stale: selected?.stale ?? false, fallbackReason: selected?.fallbackReason ?? null,
      rounding: 'half-up; 2 decimal places per day/source/category bucket',
    } };
  }
  private cents(value: string) {
    const match = /^(\d+)\.(\d{2})$/.exec(value);
    if (!match) throw new ServiceUnavailableException('Invalid source budget total');
    return BigInt(match[1]) * 100n + BigInt(match[2]);
  }
  private decimal(value: bigint) { return `${value / 100n}.${(value % 100n).toString().padStart(2, '0')}`; }
  private fraction(value: string) {
    const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(value);
    if (!match || value.length > 100 || Math.abs(Number(match[3] ?? 0)) > 100) throw new ServiceUnavailableException('Invalid cached exchange rate');
    const exponent = Number(match[3] ?? 0) - (match[2]?.length ?? 0);
    const digits = BigInt(match[1] + (match[2] ?? ''));
    if (!digits) throw new ServiceUnavailableException('Invalid cached exchange rate');
    return exponent >= 0 ? { n: digits * 10n ** BigInt(exponent), d: 1n } : { n: digits, d: 10n ** BigInt(-exponent) };
  }
}
