import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './client';

describe('ApiClient DELETE requests', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends a JSON body with cookie credentials when provided', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ message: 'ok' }) });
    vi.stubGlobal('fetch', fetchMock);
    await apiClient.delete('/users/me', { body: JSON.stringify({ confirmDeactivation: true }) });
    const [, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(request.method).toBe('DELETE');
    expect(request.body).toBe('{"confirmDeactivation":true}');
    expect(request.credentials).toBe('include');
    expect(request.headers).toMatchObject({ 'Content-Type': 'application/json', Accept: 'application/json' });
  });

  it('keeps DELETE without a body backward compatible', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    vi.stubGlobal('fetch', fetchMock);
    await apiClient.delete('/posts/post-id');
    const [, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(request.method).toBe('DELETE');
    expect(request.body).toBeUndefined();
    expect(request.credentials).toBe('include');
  });
});

describe('ApiClient field validation errors', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('preserves the server field path for inline form feedback', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({
        statusCode: 400,
        message: 'Must be between 0 and 2',
        field: 'passengers.0.extraBags',
      }),
    }));

    await expect(apiClient.post('/flight-bookings/summary', {})).rejects.toMatchObject({
      statusCode: 400,
      message: 'Must be between 0 and 2',
      field: 'passengers.0.extraBags',
    });
  });
});
