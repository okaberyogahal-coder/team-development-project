import assert from 'node:assert/strict';
import test from 'node:test';
import {
  invalidateNaviPopularityCache,
  readCachedNaviPopularity,
  writeCachedNaviPopularity,
} from '../../server/ai-navi/popularity-cache';

test('caches popularity per database instance with TTL and supports immediate invalidation', () => {
  const dbA = {};
  const dbB = {};
  const sample = {start: 0, end: 1000, activeUsers: 5, items: [{materialId: 'm1', users: 4, ratio: 0.8, popular: true}]};

  assert.equal(readCachedNaviPopularity(dbA, 100), null);
  writeCachedNaviPopularity(dbA, sample, 1000);
  assert.deepEqual(readCachedNaviPopularity(dbA, 999), sample);
  assert.equal(readCachedNaviPopularity(dbA, 1000), null);
  assert.equal(readCachedNaviPopularity(dbB, 500), null);

  invalidateNaviPopularityCache();
  assert.equal(readCachedNaviPopularity(dbA, 500), null);
});
