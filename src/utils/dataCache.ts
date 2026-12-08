/**
 * Lightweight in-memory TTL + invalidation cache for PL DETAILING.
 * Prevents redundant Firestore queries when switching tabs, filtering, or paginating,
 * while guaranteeing immediate freshness whenever orders, closings, or settings mutate.
 */

interface CacheEntry<T> {
  value: T;
  timestamp: number;
}

const store = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

export function getCached<T>(key: string, maxAgeMs: number): T | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > maxAgeMs) {
    store.delete(key);
    return null;
  }
  return entry.value as T;
}

export function setCached<T>(key: string, value: T): void {
  store.set(key, { value, timestamp: Date.now() });
}

export function invalidateCachePrefix(prefix: string): void {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}

export function invalidateOrderRelatedCaches(): void {
  invalidateCachePrefix('orders:');
  invalidateCachePrefix('revenue:');
  invalidateCachePrefix('closing:');
  invalidateCachePrefix('finance:');
  invalidateCachePrefix('audit:');
}

export function invalidateInventoryFinanceCaches(): void {
  invalidateCachePrefix('inventory:');
  invalidateCachePrefix('finance:');
  invalidateCachePrefix('audit:');
}

export function invalidateCatalogCaches(): void {
  invalidateCachePrefix('catalog:');
  invalidateCachePrefix('audit:');
}

export function invalidateSettingsCaches(): void {
  invalidateCachePrefix('settings:');
  invalidateCachePrefix('staff:');
  invalidateCachePrefix('audit:');
}

/**
 * Deduplicate concurrent requests for the same key and serve from cache when fresh.
 */
export async function cachedFetch<T>(
  key: string,
  maxAgeMs: number,
  fetcher: () => Promise<T>,
  forceRefresh = false
): Promise<T> {
  if (!forceRefresh) {
    const hit = getCached<T>(key, maxAgeMs);
    if (hit !== null) return hit;
  }

  const existingPromise = inFlight.get(key);
  if (existingPromise) {
    return existingPromise as Promise<T>;
  }

  const promise = fetcher()
    .then((result) => {
      setCached(key, result);
      return result;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, promise);
  return promise;
}
