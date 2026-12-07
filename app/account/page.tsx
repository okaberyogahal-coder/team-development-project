import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {getCurrentUser} from '../../server/auth/server';
import {AccountOverview} from '../components/AccountOverview';
import {getDatabase} from '../../server/db/client';
import {countIncomingFriendRequests} from '../../server/friends/store';
import {readPilotResume} from '../../server/ai-instructor/pilot';

export const metadata:Metadata = {title:'マイページ | ミライフ ME LIFE',robots:{index:false,follow:false}};

export default async function AccountPage({searchParams}:{searchParams:Promise<Record<string, string | string[] | undefined>>}) {
 const {updated, avatarUpdated} = await searchParams;
 const user = await getCurrentUser();
 if (!user) redirect('/login');
 const db = getDatabase();
 const [incoming, resume] = await Promise.all([
  countIncomingFriendRequests(db, user.id).catch(() => null),
  readPilotResume(db, user.id).catch(() => null),
 ]);
 return <AccountOverview user={user} updated={updated==='1'} avatarUpdated={avatarUpdated==='1'} incoming={incoming} resume={resume}/>;
}
