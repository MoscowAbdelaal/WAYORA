import { describe, expect, it } from 'vitest';
import { resolveApiBaseUrl } from './api-base-url';

describe('resolveApiBaseUrl', () => {
  it('uses the frontend origin in production so requests stay same-origin', () => {
    expect(resolveApiBaseUrl({
      isProduction: true,
      configuredApiUrl: 'https://wayora-hqbj.onrender.com/api',
      siteUrl: 'https://wayora-nu.vercel.app/',
    })).toBe('https://wayora-nu.vercel.app/api');
  });

  it('uses the configured API URL in local development', () => {
    expect(resolveApiBaseUrl({
      isProduction: false,
      configuredApiUrl: 'http://localhost:4100/api',
      siteUrl: 'https://wayora-nu.vercel.app',
    })).toBe('http://localhost:4100/api');
  });

  it('defaults to the local backend when no API URL is configured', () => {
    expect(resolveApiBaseUrl({ isProduction: false })).toBe('http://localhost:4000/api');
  });
});
