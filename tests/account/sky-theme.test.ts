import assert from 'node:assert/strict';
import test from 'node:test';
import { isSkyMode, resolveJstSkyMode, SKY_META, SKY_MODES } from '../../shared/sky-theme';

test('isSkyMode validates only the four supported time-of-day modes', () => {
  for (const mode of SKY_MODES) {
    assert.equal(isSkyMode(mode), true);
    assert.ok(SKY_META[mode].label.length > 0);
    assert.ok(SKY_META[mode].title.length > 0);
  }
  assert.equal(isSkyMode('midnight'), false);
  assert.equal(isSkyMode(''), false);
  assert.equal(isSkyMode(null), false);
  assert.equal(isSkyMode(undefined), false);
});

test('resolveJstSkyMode maps JST hour bands to morning, day, sunset, and night', () => {
  // JST = UTC + 9
  assert.equal(resolveJstSkyMode(new Date('2026-06-01T20:00:00Z')), 'morning'); // 05:00 JST
  assert.equal(resolveJstSkyMode(new Date('2026-06-02T01:59:00Z')), 'morning'); // 10:59 JST
  assert.equal(resolveJstSkyMode(new Date('2026-06-02T02:00:00Z')), 'day');     // 11:00 JST
  assert.equal(resolveJstSkyMode(new Date('2026-06-02T07:59:00Z')), 'day');     // 16:59 JST
  assert.equal(resolveJstSkyMode(new Date('2026-06-02T08:00:00Z')), 'sunset');  // 17:00 JST
  assert.equal(resolveJstSkyMode(new Date('2026-06-02T10:59:00Z')), 'sunset');  // 19:59 JST
  assert.equal(resolveJstSkyMode(new Date('2026-06-02T11:00:00Z')), 'night');   // 20:00 JST
  assert.equal(resolveJstSkyMode(new Date('2026-06-02T19:59:00Z')), 'night');   // 04:59 JST
});
