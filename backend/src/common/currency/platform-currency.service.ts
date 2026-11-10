import {
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Country } from '../reference/country.schema';

/** The single currency source for flight/hotel prices and all payment/refund records. */
@Injectable()
export class PlatformCurrencyService {
  constructor(
    private readonly config: ConfigService,
    @Optional()
    @InjectModel(Country.name)
    private readonly countries?: Model<Country>,
  ) {}

  /** Returns the configured transaction currency only after validating it against seeded Countries.csv data. */
  async getCurrency(): Promise<string> {
    const raw = this.config.get<string>('platformCurrency');
    const currency = raw?.trim().toUpperCase();
    if (!currency) {
      throw new ServiceUnavailableException(
        'Platform transaction currency is not configured (set PLATFORM_CURRENCY)',
      );
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new ServiceUnavailableException(
        'PLATFORM_CURRENCY must be a three-letter currency code',
      );
    }
    if (!this.countries) {
      throw new ServiceUnavailableException(
        'Platform currency cannot be validated because country reference data is unavailable',
      );
    }

    let referenceCount: number;
    let supported: { _id: unknown } | null;
    try {
      [referenceCount, supported] = await Promise.all([
        this.countries.countDocuments({}),
        this.countries.exists({ currency }),
      ]);
    } catch {
      throw new ServiceUnavailableException(
        'Platform currency cannot be validated because country reference data is unavailable',
      );
    }
    if (referenceCount === 0) {
      throw new ServiceUnavailableException(
        'Platform currency cannot be validated because Countries.csv has not been seeded',
      );
    }
    if (!supported) {
      throw new ServiceUnavailableException(
        `PLATFORM_CURRENCY ${currency} is not present in Countries.csv`,
      );
    }
    return currency;
  }

  /** Fails closed if a persisted transaction was written under another platform currency. */
  async assertConfigured(currency: string | null | undefined): Promise<string> {
    const configured = await this.getCurrency();
    if (currency !== configured) {
      throw new ServiceUnavailableException(
        `Stored transaction currency ${currency ?? '(missing)'} does not match configured platform currency ${configured}`,
      );
    }
    return configured;
  }
}
