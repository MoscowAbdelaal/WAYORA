import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './client';

describe('apiClient DELETE requests', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends an optional JSON body and includes cookie credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await apiClient.delete('/itineraries/trip/days/day', { body: JSON.stringify({ confirm: true }) });

    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(options.method).toBe('DELETE');
    expect(options.body).toBe('{"confirm":true}');
    expect(options.credentials).toBe('include');
    expect((options.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });

  it('continues to support DELETE without a body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ deleted: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await apiClient.delete('/activities/activity-id');

    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(options.method).toBe('DELETE');
    expect(options.body).toBeUndefined();
    expect(options.credentials).toBe('include');
  });
});
