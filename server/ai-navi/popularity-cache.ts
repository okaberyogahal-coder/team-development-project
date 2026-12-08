import type {NaviData} from './types';

type PopularityResult = NaviData['popularity'];
type PopularityCacheEntry = {expiresAt: number; value: PopularityResult};

let cache = new WeakMap<object, PopularityCacheEntry>();

export function readCachedNaviPopularity(db: object, nowMs: number): PopularityResult | null {
  const entry = cache.get(db);
  return entry && entry.expiresAt > nowMs ? entry.value : null;
}

export function writeCachedNaviPopularity(db: object, value: PopularityResult, expiresAt: number): void {
  cache.set(db, {expiresAt, value});
}

export function invalidateNaviPopularityCache(): void {
  cache = new WeakMap<object, PopularityCacheEntry>();
}
