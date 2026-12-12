import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {getCurrentUser} from '../../server/auth/server';
import {AccountOverview, type AccountActivity} from '../components/AccountOverview';
import {getDatabase} from '../../server/db/client';
import {countIncomingFriendRequests} from '../../server/friends/store';
import {readPilotResume} from '../../server/ai-instructor/pilot';
import {plazaPresenceLifetimeMs} from '../../shared/plaza-people';

export const metadata:Metadata = {title:'マイページ | ミライフ ME LIFE',robots:{index:false,follow:false}};

function jstTimeOfDay(): AccountActivity['timeOfDay'] {
 const hour = Number(new Intl.DateTimeFormat('en-US', {timeZone: 'Asia/Tokyo', hour: 'numeric', hour12: false}).format(new Date()));
 if (hour >= 5 && hour < 11) return 'morning';
 if (hour >= 11 && hour < 18) return 'afternoon';
 return 'evening';
}

export default async function AccountPage({searchParams}:{searchParams:Promise<Record<string, string | string[] | undefined>>}) {
 const {updated, avatarUpdated} = await searchParams;
 const user = await getCurrentUser();
 if (!user) redirect('/login');
 const db = getDatabase();
 const now = new Date();
 const cutoff = new Date(now.getTime() - plazaPresenceLifetimeMs);
 const [incoming, resume, progressRows, friendCount, presenceRows] = await Promise.all([
  countIncomingFriendRequests(db, user.id).catch(() => null),
  readPilotResume(db, user.id).catch(() => null),
  db.materialProgress.findMany({where: {userId: user.id}, select: {status: true}}).catch(() => null),
  db.friendConnection.count({where: {status: 'ACCEPTED', OR: [{userAId: user.id}, {userBId: user.id}]}}).catch(() => null),
  db.plazaPresence.findMany({
   where: {
    lastSeenAt: {gt: cutoff},
    session: {expiresAt: {gt: now}, user: {deletedAt: null, status: {not: 'SUSPENDED'}}},
   },
   select: {session: {select: {userId: true}}},
  }).catch(() => null),
 ]);
 const activity: AccountActivity = {
  timeOfDay: jstTimeOfDay(),
  viewedMaterials: progressRows ? progressRows.length : null,
  completedMaterials: progressRows ? progressRows.filter(row => row.status === 'COMPLETED').length : null,
  friendCount,
  plazaOnline: presenceRows ? new Set(presenceRows.map(row => row.session.userId)).size : null,
 };
 return <AccountOverview user={user} updated={updated==='1'} avatarUpdated={avatarUpdated==='1'} incoming={incoming} resume={resume} activity={activity}/>;
}
