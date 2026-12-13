export function createApiProxyRewrites(apiOrigin?: string) {
  const configuredOrigin = apiOrigin?.trim();
  if (!configuredOrigin) return [];

  const upstream = new URL(configuredOrigin);
  const isLocalHttp = upstream.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(upstream.hostname);
  if (upstream.protocol !== 'https:' && !isLocalHttp) {
    throw new Error('WAYORA_API_ORIGIN must use HTTPS (HTTP is allowed only for localhost).');
  }
  if (upstream.pathname !== '/' || upstream.search || upstream.hash || upstream.username || upstream.password) {
    throw new Error('WAYORA_API_ORIGIN must be an origin only, without a path, query, or credentials.');
  }

  return [
    {
      source: '/api/:path*',
      destination: `${upstream.origin}/api/:path*`,
    },
  ];
}
