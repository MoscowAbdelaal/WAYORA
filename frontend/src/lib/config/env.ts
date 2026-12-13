import { resolveApiBaseUrl } from './api-base-url';

export const env = {
  apiUrl: resolveApiBaseUrl({
    isProduction: process.env.NODE_ENV === 'production',
    configuredApiUrl: process.env.NEXT_PUBLIC_API_URL,
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
  }),
  stripePublishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || '',
  isProduction: process.env.NODE_ENV === 'production',
};

