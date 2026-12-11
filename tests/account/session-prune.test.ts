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

test('pruneExpiredSessions prunes expired auth sessions, rate limits, and stale plaza presence', async () => {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://example.invalid/db';
  const calls: string[] = [];
  const fakeDb = {
    authSession: {
      deleteMany: async (arg: {where: {expiresAt: {lt: Date}}}) => {
        assert.ok(arg.where.expiresAt.lt instanceof Date);
        calls.push('authSession');
        return {count: 1};
      },
    },
    authRateLimit: {
      deleteMany: async (arg: {where: {lastRequest: {lt: bigint}}}) => {
        assert.equal(typeof arg.where.lastRequest.lt, 'bigint');
        calls.push('authRateLimit');
        return {count: 2};
      },
    },
    plazaPresence: {
      deleteMany: async (arg: {where: {lastSeenAt: {lt: Date}}}) => {
        assert.ok(arg.where.lastSeenAt.lt instanceof Date);
        calls.push('plazaPresence');
        return {count: 3};
      },
    },
  };
  try {
    const ok = await pruneExpiredSessions(() => fakeDb as never, 60_000);
    assert.equal(ok, true);
    assert.deepEqual(calls.sort(), ['authRateLimit', 'authSession', 'plazaPresence']);
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
});
