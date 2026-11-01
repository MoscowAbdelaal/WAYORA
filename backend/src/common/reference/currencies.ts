export const SUPPORTED_CURRENCIES = ['USD', 'EUR', 'GBP', 'EGP', 'SAR', 'AED'] as const;
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];
