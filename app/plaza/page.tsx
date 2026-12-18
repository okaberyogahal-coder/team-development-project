import {getCurrentWorldUser} from '../../server/auth/server';
import {redirect} from 'next/navigation';
import {worldProfileReady} from '../../shared/profile-demographics';
import type {Metadata} from 'next';
import './unity.css';
import { WorldFullscreen } from '../components/WorldFullscreen';
import { UnityExperience } from '../components/UnityExperience';
import { PlazaAiNavi } from '../components/PlazaAiNavi';
import { profileEditHref } from '../../shared/account-navigation';
export const metadata:Metadata={title:'交流空間 | ミライフ',description:'アバターで集まり、世代を超えておしゃべりするミライフの交流空間。'};
export default async function PlazaPage({searchParams}: {searchParams: Promise<{navi?: string}>}){
 // Keep the public world available while its session endpoint offers a retry.
 const openNavi = (await searchParams).navi === '1';
 const user=await getCurrentWorldUser().catch(() => null);
 if(user&&!worldProfileReady(user.profile)) redirect(profileEditHref(openNavi ? 'plaza-navi' : 'plaza'));
 const initialSession = user && user.profile ? {
  authenticated: true,
  ownerId: user.id,
  state: 'authenticated',
  status: `${user.profile.nickname || '利用者'}さんで参加中`,
  avatarId: user.profile.avatarId ?? null,
  busy: false,
  canRetry: false,
  error: '',
 } : {
  authenticated: false,
  ownerId: null,
  state: 'guest',
  status: 'ゲストで見学中',
  avatarId: null,
  busy: false,
  canRetry: false,
  error: '',
 };
 return <main className="unity-page world-page">
  <WorldFullscreen initialSession={initialSession} navi={<PlazaAiNavi openOnLoad={openNavi} />}>
   <UnityExperience mode="world" />
  </WorldFullscreen>
 </main>;
}
