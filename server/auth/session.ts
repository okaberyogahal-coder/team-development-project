import type {PrismaClient} from '../../generated/prisma/client';
import {createAuth} from './config';

const sessionCookiePattern = /(?:^|;\s*)(?:__Secure-)?melife\.session_token=/;

type SessionUserStatus = {
  id: string;
  status?: string | null;
  deletedAt?: Date | string | null;
};

function sessionUserActive(user: SessionUserStatus): boolean | null {
  if (user.status === undefined) return null;
  return !user.deletedAt && user.status !== 'SUSPENDED';
}

/** Lightweight session check that avoids extra DB round-trips using Better Auth's joined user fields. */
export async function readAccountIdentity(requestHeaders: Headers, database: () => PrismaClient) {
  if (!sessionCookiePattern.test(requestHeaders.get('cookie') || '')) return null;
  const db = database();
  const session = await createAuth(db).api.getSession({headers: requestHeaders});
  if (!session) return null;
  const active = sessionUserActive(session.user as SessionUserStatus);
  if (active === false) return null;
  if (active === null) {
    const user = await db.user.findUnique({
      where: {id: session.user.id},
      select: {id: true, status: true, deletedAt: true},
    });
    if (!user || user.deletedAt || user.status === 'SUSPENDED') return null;
  }
  return {userId: session.user.id, sessionId: session.session.id};
}

/** World/Unity/Friends session lookup without joining learning_preferences or large bio text. */
export async function readAccountWorldSession(requestHeaders: Headers, database: () => PrismaClient) {
  const identity = await readAccountIdentity(requestHeaders, database);
  if (!identity) return null;
  const db = database();
  const profile = await db.userProfile.findUnique({
    where: {userId: identity.userId},
    select: {
      nickname: true,
      avatarId: true,
      avatarAppearance: true,
      avatarVersion: true,
      gender: true,
      age: true,
      teaches: true,
      wantsToLearn: true,
    },
  });
  return {
    user: {id: identity.userId, profile},
    sessionId: identity.sessionId,
  };
}

export async function pruneExpiredSessions(
  database: () => PrismaClient,
  retentionMs = 24 * 60 * 60 * 1000,
): Promise<boolean> {
  if (!process.env.DATABASE_URL) return false;
  try {
    const db = database();
    const cutoffMs = Date.now() - retentionMs;
    const cutoff = new Date(cutoffMs);
    await Promise.all([
      db.authSession.deleteMany({where: {expiresAt: {lt: cutoff}}}),
      db.authRateLimit.deleteMany({where: {lastRequest: {lt: BigInt(cutoffMs)}}}),
      db.plazaPresence.deleteMany({where: {lastSeenAt: {lt: cutoff}}}),
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function readAccountSession(requestHeaders: Headers, database: () => PrismaClient) {
  if (!sessionCookiePattern.test(requestHeaders.get('cookie') || '')) return null;
  const db = database();
  const session = await createAuth(db).api.getSession({headers: requestHeaders});
  if (!session) return null;
  const active = sessionUserActive(session.user as SessionUserStatus);
  if (active === false) return null;
  const user = await db.user.findUnique({
    where: {id: session.user.id},
    select: {id: true, email: true, status: true, deletedAt: true, profile: true, preferences: true},
  });
  if (!user || user.deletedAt || user.status === 'SUSPENDED') return null;
  return {user, sessionId: session.session.id};
}
