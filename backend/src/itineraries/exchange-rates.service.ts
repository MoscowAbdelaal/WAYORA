import { BadRequestException, Inject, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Country } from '../common/reference/country.schema';
import { ExchangeRateSnapshot } from './schemas/exchange-rate-snapshot.schema';

export const FX_FETCH = 'ITINERARY_FX_FETCH';
export const FX_CLOCK = 'ITINERARY_FX_CLOCK';
export interface RateSelection { snapshot: ExchangeRateSnapshot; cached: boolean; stale: boolean; fallbackReason: string | null }

/** ITN-18 only; never used by booking/payment currency services. */
@Injectable()
export class ExchangeRatesService {
  private readonly inFlight = new Map<string, Promise<boolean>>();
  constructor(
    private readonly config: ConfigService,
    @Optional() @InjectModel(Country.name) private readonly countries?: Model<Country>,
    @Optional() @InjectModel(ExchangeRateSnapshot.name) private readonly snapshots?: Model<ExchangeRateSnapshot>,
    @Optional() @Inject(FX_FETCH) private readonly request: typeof fetch = (...args) => fetch(...args),
    @Optional() @Inject(FX_CLOCK) private readonly clock: () => Date = () => new Date(),
  ) {}
  async supported(): Promise<Set<string>> {
    if (!this.countries) throw new ServiceUnavailableException('Currency reference data is unavailable');
    const values = await this.countries.distinct('currency', { currency: { $type: 'string', $ne: '' } });
    const codes = new Set(values.filter((value): value is string => typeof value === 'string')
      .map((value) => value.trim().toUpperCase()).filter((value) => /^[A-Z]{3}$/.test(value)));
    if (!codes.size) throw new ServiceUnavailableException('Seed Countries.csv currency data first');
    return codes;
  }
  validate(code: string, supported: Set<string>) {
    if (!supported.has(code)) throw new BadRequestException(`Unsupported itinerary currency: ${code}`);
  }
  private model() {
    if (!this.snapshots) throw new ServiceUnavailableException('Exchange-rate cache is unavailable');
    return this.snapshots;
  }
  async select(required: string[], supported: Set<string>): Promise<RateSelection> {
    required.forEach((code) => this.validate(code, supported));
    const today = this.clock().toISOString().slice(0, 10), model = this.model();
    let daily = await model.findById(today).lean().exec();
    let fetched = false;
    if (!daily) {
      let task = this.inFlight.get(today);
      const ownsTask = !task;
      if (!task) {
        task = this.refresh(today, supported); this.inFlight.set(today, task);
      }
      try { fetched = (await task) && ownsTask; } finally { if (this.inFlight.get(today) === task) this.inFlight.delete(today); }
      daily = await model.findById(today).lean().exec();
    }
    const deadline = Date.now() + 12000;
    while (daily?.status === 'fetching') {
      const fallback = await this.latest(required);
      if (fallback) return this.selection(fallback, today, true, 'refresh-in-progress');
      if (Date.now() >= deadline) throw new ServiceUnavailableException('Exchange rates are being refreshed; retry later');
      await new Promise((resolve) => setTimeout(resolve, 25));
      daily = await model.findById(today).lean().exec();
    }
    const snapshot = await this.latest(required);
    if (!snapshot) throw new ServiceUnavailableException('No cached exchange-rate snapshot covers the required currencies');
    return this.selection(snapshot, today, !fetched || snapshot._id !== today,
      daily?.status === 'failed' ? 'daily-refresh-failed' : snapshot._id !== today ? 'missing-current-pairs' : null);
  }
  private selection(snapshot: ExchangeRateSnapshot, today: string, cached: boolean, fallbackReason: string | null): RateSelection {
    return { snapshot, cached, stale: snapshot._id !== today || snapshot.rateDate! < today, fallbackReason };
  }
  private latest(required: string[]) {
    return this.model().findOne({ status: 'ready', ...Object.fromEntries(required.map((code) => [`rates.${code}`, { $exists: true }])) })
      .sort({ rateDate: -1, fetchedAt: -1 }).lean().exec();
  }
  private async refresh(today: string, supported: Set<string>): Promise<boolean> {
    const model = this.model();
    const baseCurrency = (this.config.get<string>('fxrates.baseCurrency') ?? 'USD').trim().toUpperCase();
    if (!supported.has(baseCurrency)) throw new ServiceUnavailableException('Configured FX base currency must occur in seeded Countries.csv');
    let endpoint: URL;
    try { endpoint = new URL(this.config.get<string>('fxrates.apiUrl') ?? 'https://api.fxratesapi.com/latest'); } catch {
      throw new ServiceUnavailableException('Invalid FX provider URL');
    }
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) throw new ServiceUnavailableException('FX provider must use HTTPS without URL credentials');
    try { await model.create({ _id: today, status: 'fetching', provider: 'FXRatesAPI', baseCurrency, attemptedAt: this.clock() }); } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) return false;
      throw new ServiceUnavailableException('Exchange-rate refresh could not be reserved');
    }
    try {
      endpoint.searchParams.set('base', baseCurrency);
      endpoint.searchParams.set('currencies', [...supported].sort().join(','));
      endpoint.searchParams.set('resolution', '1d');
      const key = this.config.get<string>('fxrates.apiKey')?.trim();
      if (key) endpoint.searchParams.set('api_key', key);
      const response = await this.request(endpoint, { signal: AbortSignal.timeout(10000), redirect: 'error' });
      if (!response.ok) throw new Error('FX provider failed');
      const payload: unknown = await response.json();
      const parsed = this.parse(payload, baseCurrency, supported, today);
      const result = await model.updateOne({ _id: today, status: 'fetching' }, { $set: { ...parsed, status: 'ready', fetchedAt: this.clock() } });
      if (result.matchedCount !== 1) throw new Error('FX cache could not be finalized');
    } catch {
      // Do not log provider URLs, keys, payloads or arbitrary upstream error messages.
      await model.updateOne({ _id: today, status: 'fetching' }, { $set: { status: 'failed' } });
    }
    return true;
  }
  private parse(payload: unknown, base: string, supported: Set<string>, today: string) {
    if (!payload || typeof payload !== 'object') throw new Error('Invalid FX response');
    const data = payload as Record<string, unknown>;
    if (data.success !== true || data.base !== base || typeof data.date !== 'string' || !data.rates || typeof data.rates !== 'object' || Array.isArray(data.rates)) throw new Error('Invalid FX response');
    const date = new Date(data.date);
    if (!/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(data.date) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== data.date.slice(0, 10) || date.toISOString().slice(0, 10) > today) throw new Error('Invalid FX date');
    const rates: Record<string, string> = {};
    for (const code of supported) {
      const value = (data.rates as Record<string, unknown>)[code];
      if (value === undefined) continue;
      const text = String(value), exponent = /e([+-]?\d+)$/i.exec(text);
      if ((typeof value !== 'number' && typeof value !== 'string') || text.length > 100 || Math.abs(Number(exponent?.[1] ?? 0)) > 100 || !/^(?:\d+(?:\.\d+)?)(?:e[+-]?\d+)?$/i.test(text) || !Number.isFinite(Number(value)) || Number(value) <= 0) throw new Error('Invalid FX rate');
      rates[code] = String(value);
    }
    if (rates[base] && Number(rates[base]) !== 1) throw new Error('Invalid FX base identity');
    rates[base] = '1'; // The declared base-to-itself identity, not a substituted foreign quote.
    return { rates, providerDate: data.date, rateDate: date.toISOString().slice(0, 10) };
  }
}
