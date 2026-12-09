import 'server-only';
import type {PrismaClient} from '../../generated/prisma/client';
import {ageBadge} from '../../shared/profile-demographics';
import {plazaPresenceLifetimeMs, type PlazaPerson} from '../../shared/plaza-people';
import {readFriendConnectionStates} from '../friends/store';

export async function refreshPlazaPeople(database: PrismaClient, userId: string, sessionId: string): Promise<PlazaPerson[]> {
  const now = new Date();
  const cutoff = new Date(now.getTime() - plazaPresenceLifetimeMs);
  const [, presences] = await Promise.all([
    database.plazaPresence.upsert({
      where: {sessionId},
      create: {sessionId, lastSeenAt: now},
      update: {lastSeenAt: now},
    }),
    database.plazaPresence.findMany({
      where: {
        lastSeenAt: {gt: cutoff},
        session: {
          expiresAt: {gt: now},
          userId: {not: userId},
          user: {
            deletedAt: null,
            status: {not: 'SUSPENDED'},
            profile: {is: {gender: {in: ['male', 'female']}, age: {gte: 18, lte: 130}}},
          },
        },
      },
      select: {
        session: {
          select: {
            user: {
              select: {id: true, profile: {select: {nickname: true, age: true, teaches: true, wantsToLearn: true}}},
            },
          },
        },
      },
    }),
  ]);
  const uniqueById = new Map<string, {id: string; profile: {nickname: string; age: number | null; teaches: string[]; wantsToLearn: string[]}}>();
  for (const row of presences) {
    const user = row.session.user;
    if (user.profile && !uniqueById.has(user.id)) {
      uniqueById.set(user.id, {id: user.id, profile: user.profile});
    }
  }
  const people = Array.from(uniqueById.values()).sort(
    (a, b) => a.profile.nickname.localeCompare(b.profile.nickname, 'ja') || a.id.localeCompare(b.id),
  );
  const states = await readFriendConnectionStates(database, userId, people.map(person => person.id));
  return people.map(({id, profile}) => ({
    id,
    nickname: profile.nickname,
    ageBadge: ageBadge(profile.age),
    teaches: profile.teaches,
    wantsToLearn: profile.wantsToLearn,
    connectionStatus: states.get(id) ?? 'none',
  }));
}
