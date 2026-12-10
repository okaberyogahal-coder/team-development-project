import assert from 'node:assert/strict';
import test from 'node:test';
import {pruneExpiredSessions} from '../../server/auth/session';

test('pruneExpiredSessions skips cleanly when DATABASE_URL is unset and swallows synchronous getter errors', async () => {
  const previous = process.env.DATABASE_URL;
  try {
    delete process.env.DATABASE_URL;
    let called = false;
    const skipped = await pruneExpiredSessions(() => {
      called = true;
      throw new Error('should not be called');
    });
    assert.equal(skipped, false);
    assert.equal(called, false);

    process.env.DATABASE_URL = 'invalid-url';
    const handled = await pruneExpiredSessions(() => {
      throw new Error('DATABASE_URL must be postgres');
    });
    assert.equal(handled, false);
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
});
