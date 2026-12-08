import assert from 'node:assert/strict';
import test from 'node:test';
import {
  invalidateNaviPopularityCache,
  readCachedNaviPopularity,
  readPopularityEpoch,
  writeCachedNaviPopularity,
} from '../../server/ai-navi/popularity-cache';

test('caches popularity per database instance with TTL and rejects stale-epoch writes after invalidation', () => {
  const dbA = {};
  const dbB = {};
  const sample = {start: 0, end: 1000, activeUsers: 5, items: [{materialId: 'm1', users: 4, ratio: 0.8, popular: true}]};

  const epochBefore = readPopularityEpoch();
  assert.equal(readCachedNaviPopularity(dbA, 100), null);
  assert.equal(writeCachedNaviPopularity(dbA, sample, 1000, epochBefore), true);
  assert.deepEqual(readCachedNaviPopularity(dbA, 999), sample);
  assert.equal(readCachedNaviPopularity(dbA, 1000), null);
  assert.equal(readCachedNaviPopularity(dbB, 500), null);

  // Invalidation increments epoch so an in-flight transaction started at epochBefore cannot repopulate stale data.
  invalidateNaviPopularityCache();
  assert.equal(readCachedNaviPopularity(dbA, 500), null);
  assert.equal(writeCachedNaviPopularity(dbA, sample, 2000, epochBefore), false);
  assert.equal(readCachedNaviPopularity(dbA, 500), null);

  const epochAfter = readPopularityEpoch();
  assert.equal(writeCachedNaviPopularity(dbA, sample, 2000, epochAfter), true);
  assert.deepEqual(readCachedNaviPopularity(dbA, 500), sample);
});
