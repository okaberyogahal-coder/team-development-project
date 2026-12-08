import type {PrismaClient} from '../../generated/prisma/client';
import {createAuth} from './config';

const sessionCookiePattern = /(?:^|;\s*)(?:__Secure-)?melife\.session_token=/;

/** Lightweight session check that skips joining user_profiles and learning_preferences. */
export async function readAccountIdentity(requestHeaders: Headers, database: () => PrismaClient) {
  if (!sessionCookiePattern.test(requestHeaders.get('cookie') || '')) return null;
  const db = database();
  const session = await createAuth(db).api.getSession({headers: requestHeaders});
  if (!session) return null;
  const user = await db.user.findUnique({
    where: {id: session.user.id},
    select: {id: true, status: true, deletedAt: true},
  });
  if (!user || user.deletedAt || user.status === 'SUSPENDED') return null;
  return {userId: user.id, sessionId: session.session.id};
}

export async function readAccountSession(requestHeaders: Headers, database: () => PrismaClient) {
  if (!sessionCookiePattern.test(requestHeaders.get('cookie') || '')) return null;
  const db = database();
  const session = await createAuth(db).api.getSession({headers: requestHeaders});
  if (!session) return null;
  const user = await db.user.findUnique({
    where: {id: session.user.id},
    select: {id: true, email: true, status: true, deletedAt: true, profile: true, preferences: true},
  });
  if (!user || user.deletedAt || user.status === 'SUSPENDED') return null;
  return {user, sessionId: session.session.id};
}
