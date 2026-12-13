import { describe, expect, it } from 'vitest';
import { createApiProxyRewrites } from './api-proxy';

describe('createApiProxyRewrites', () => {
  it('does not add a proxy when no upstream is configured', () => {
    expect(createApiProxyRewrites()).toEqual([]);
  });

  it('proxies the browser API path to the configured HTTPS backend origin', () => {
    expect(createApiProxyRewrites('https://wayora-hqbj.onrender.com')).toEqual([
      {
        source: '/api/:path*',
        destination: 'https://wayora-hqbj.onrender.com/api/:path*',
      },
    ]);
  });

  it('allows HTTP only for local development upstreams', () => {
    expect(createApiProxyRewrites('http://localhost:4000')).toEqual([
      {
        source: '/api/:path*',
        destination: 'http://localhost:4000/api/:path*',
      },
    ]);
    expect(() => createApiProxyRewrites('http://api.example.com')).toThrow('must use HTTPS');
  });

  it('rejects paths and credentials in the upstream setting', () => {
    expect(() => createApiProxyRewrites('https://api.example.com/api')).toThrow('must be an origin only');
    expect(() => createApiProxyRewrites('https://user:pass@api.example.com')).toThrow('must be an origin only');
  });
});
