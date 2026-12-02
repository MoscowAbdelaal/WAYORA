import { apiClient } from './client';
import type { ReferenceCatalog } from '../../types/reference-data';

const STALE_TIME_MS = 60 * 60 * 1000;
let cached: { value: ReferenceCatalog; expiresAt: number } | undefined;
let pending: Promise<ReferenceCatalog> | undefined;

/** Seeded lookup data changes rarely; cache it in memory only and coalesce concurrent requests. */
export function getReferenceCatalog(): Promise<ReferenceCatalog> {
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);
  if (pending) return pending;
  pending = apiClient.get<ReferenceCatalog>('/reference-data', undefined, { cache: 'no-store' })
    .then((value) => {
      cached = { value, expiresAt: Date.now() + STALE_TIME_MS };
      return value;
    })
    .finally(() => { pending = undefined; });
  return pending;
}

export function clearReferenceCatalogCache(): void {
  cached = undefined;
  pending = undefined;
}
