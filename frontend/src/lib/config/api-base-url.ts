type ApiBaseUrlOptions = {
  isProduction: boolean;
  configuredApiUrl?: string;
  siteUrl?: string;
};

export function resolveApiBaseUrl({ isProduction, configuredApiUrl, siteUrl }: ApiBaseUrlOptions) {
  const siteOrigin = siteUrl?.trim().replace(/\/+$/, '');
  if (isProduction && siteOrigin) return `${siteOrigin}/api`;
  return configuredApiUrl?.trim() || 'http://localhost:4000/api';
}
