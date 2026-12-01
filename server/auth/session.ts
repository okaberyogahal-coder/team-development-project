import type {PrismaClient} from '../../generated/prisma/client';
import {createAuth} from './config';

export async function readAccountSession(requestHeaders: Headers, database: () => PrismaClient) {
  if (!/(?:^|;\s*)(?:__Secure-)?melife\.session_token=/.test(requestHeaders.get('cookie') || '')) return null;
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
