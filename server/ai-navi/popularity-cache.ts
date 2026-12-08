import type {NaviData} from './types';

type PopularityResult = NaviData['popularity'];
type PopularityCacheEntry = {expiresAt: number; value: PopularityResult};

let cache = new WeakMap<object, PopularityCacheEntry>();
let epoch = 0;

export function readPopularityEpoch(): number {
  return epoch;
}

export function readCachedNaviPopularity(db: object, nowMs: number): PopularityResult | null {
  const entry = cache.get(db);
  return entry && entry.expiresAt > nowMs ? entry.value : null;
}

export function writeCachedNaviPopularity(
  db: object,
  value: PopularityResult,
  expiresAt: number,
  expectedEpoch: number,
): boolean {
  if (expectedEpoch !== epoch) return false;
  cache.set(db, {expiresAt, value});
  return true;
}

export function invalidateNaviPopularityCache(): void {
  epoch++;
  cache = new WeakMap<object, PopularityCacheEntry>();
}
