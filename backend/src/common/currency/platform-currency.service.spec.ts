import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PlatformCurrencyService } from './platform-currency.service';

describe('PlatformCurrencyService', () => {
  let configured: string;
  let referenceCount: number;
  let exists: boolean;
  let service: PlatformCurrencyService;

  beforeEach(() => {
    configured = 'EGP';
    referenceCount = 4;
    exists = true;
    const config = {
      get: jest.fn(() => configured),
    } as unknown as ConfigService;
    const countries = {
      countDocuments: jest.fn(async () => referenceCount),
      exists: jest.fn(async () => (exists ? { _id: 'country' } : null)),
    };
    service = new PlatformCurrencyService(config, countries as never);
  });

  it('returns the single configured code after validating it against Countries.csv reference data', async () => {
    await expect(service.getCurrency()).resolves.toBe('EGP');
  });

  it('normalizes the configured code before validation', async () => {
    configured = ' egp ';
    await expect(service.getCurrency()).resolves.toBe('EGP');
  });

  it.each(['', 'US', 'USDD', '12D'])(
    'rejects missing or malformed configuration (%j)',
    async (value) => {
      configured = value;
      await expect(service.getCurrency()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    },
  );

  it('rejects a syntactically valid code absent from country reference data', async () => {
    exists = false;
    await expect(service.getCurrency()).rejects.toThrow(
      'PLATFORM_CURRENCY EGP is not present in Countries.csv',
    );
  });

  it('rejects an unseeded country reference collection', async () => {
    referenceCount = 0;
    exists = false;
    await expect(service.getCurrency()).rejects.toThrow(
      'Countries.csv has not been seeded',
    );
  });

  it('rejects missing country reference access', async () => {
    service = new PlatformCurrencyService(
      { get: () => 'EGP' } as never,
      undefined,
    );
    await expect(service.getCurrency()).rejects.toThrow(
      'country reference data is unavailable',
    );
  });

  it('rejects a persisted transaction currency that differs from configuration', async () => {
    await expect(service.assertConfigured('USD')).rejects.toThrow(
      'does not match configured platform currency EGP',
    );
  });
});
