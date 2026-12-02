import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './client';
import { clearReferenceCatalogCache, getReferenceCatalog } from './reference-data';

vi.mock('./client', () => ({ apiClient: { get: vi.fn() } }));

describe('reference data client', () => {
  beforeEach(() => {
    clearReferenceCatalogCache();
    vi.mocked(apiClient.get).mockReset();
  });

  it('loads and caches the canonical catalog in memory', async () => {
    const catalog = { countries: [{ code: 'EG', name: 'Egypt', currency: 'EGP' }], cities: [], attractions: [] };
    vi.mocked(apiClient.get).mockResolvedValue(catalog);
    await expect(getReferenceCatalog()).resolves.toEqual(catalog);
    await expect(getReferenceCatalog()).resolves.toEqual(catalog);
    expect(apiClient.get).toHaveBeenCalledTimes(1);
    expect(apiClient.get).toHaveBeenCalledWith('/reference-data', undefined, { cache: 'no-store' });
  });

  it('shares an in-flight request, then retries after a failure', async () => {
    let resolve!: (value: { countries: []; cities: []; attractions: [] }) => void;
    vi.mocked(apiClient.get).mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const first = getReferenceCatalog();
    const second = getReferenceCatalog();
    expect(apiClient.get).toHaveBeenCalledTimes(1);
    resolve({ countries: [], cities: [], attractions: [] });
    await expect(Promise.all([first, second])).resolves.toHaveLength(2);
    clearReferenceCatalogCache();
    vi.mocked(apiClient.get).mockRejectedValueOnce(new Error('temporary failure'));
    await expect(getReferenceCatalog()).rejects.toThrow('temporary failure');
    const catalog = { countries: [], cities: [], attractions: [] };
    vi.mocked(apiClient.get).mockResolvedValueOnce(catalog);
    await expect(getReferenceCatalog()).resolves.toEqual(catalog);
    expect(apiClient.get).toHaveBeenCalledTimes(3);
  });
});
