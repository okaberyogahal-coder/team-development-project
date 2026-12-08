"use client";

import {useEffect, useMemo, useRef, useState} from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {resolveAccountAvatar} from '../../shared/account-avatar';
import type {AccountAvatar} from '../../shared/account-avatar-save';
import {isV3Appearance} from '../../shared/avatar-v3';
import type {DemoProfile} from '../../shared/demo-profile';

type PreviewState = 'idle' | 'loading' | 'ready' | 'missing' | 'incomplete' | 'error';

const v3BaseIds = new Set(['young-man', 'young-woman', 'middle-aged-man', 'middle-aged-woman', 'elderly-man', 'elderly-woman']);

function posterSrc(profile: DemoProfile | null): string | null {
 if (!profile || !isV3Appearance(profile.appearance)) return null;
 const id = profile.appearance.choice.baseAvatarId;
 return v3BaseIds.has(id) ? `/images/avatar-v3-unified-20261104/base/${id}.png` : null;
}

export function AccountAvatarPreview({ownerId,nickname,gender,accountAvatar}:{ownerId:string;nickname:string;gender:string|null;accountAvatar:AccountAvatar}) {
 const frame = useRef<HTMLIFrameElement>(null);
 const readyRef = useRef(false);
 const [state,setState] = useState<PreviewState>('idle');
 const [displayProfile,setDisplayProfile] = useState<DemoProfile|null>(null);
 const [load3d,setLoad3d] = useState(false);
 const [attempt,setAttempt] = useState(0);
 const accountOwnerId = accountAvatar.ownerId;
 const accountVersion = accountAvatar.version;
 const serializedAppearance = JSON.stringify(accountAvatar.appearance);
 const stableAccountAvatar = useMemo<AccountAvatar>(
  () => ({ownerId: accountOwnerId, version: accountVersion, appearance: serializedAppearance === 'null' ? null : JSON.parse(serializedAppearance)}),
  [accountOwnerId, accountVersion, serializedAppearance],
 );
 // Resolve the browser fallback after hydration and mount the 3D iframe only on user request.
 /* eslint-disable react-hooks/set-state-in-effect */
 useEffect(()=>{
  if(gender!=='male'&&gender!=='female'){readyRef.current=false;setDisplayProfile(null);setLoad3d(false);setState('incomplete');return;}
  let profile: DemoProfile | null;
  try { profile = resolveAccountAvatar({getItem:key=>window.localStorage.getItem(key)},ownerId,nickname,stableAccountAvatar); }
  catch { readyRef.current=false; setDisplayProfile(null); setLoad3d(false); setState('error'); return; }
  if (!profile) { readyRef.current=false; setDisplayProfile(null); setLoad3d(false); setState('missing'); return; }
  setDisplayProfile(profile);
  if (!load3d) { readyRef.current=false; setState('idle'); return; }
  const alreadyReady = readyRef.current && Boolean(frame.current?.contentWindow);
  if (!alreadyReady) setState('loading');
  else frame.current?.contentWindow?.postMessage({type:'melife:initialize',mode:'profile',profile:{...profile,gender}},window.location.origin);
  const timer = alreadyReady ? undefined : setTimeout(()=>{readyRef.current=false;setState('error');},90000);
  function receive(event:MessageEvent) {
   if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
   if (event.data?.type === 'melife:ready') {
    frame.current?.contentWindow?.postMessage({type:'melife:initialize',mode:'profile',profile:{...profile,gender}},window.location.origin);
   } else if (event.data?.type === 'melife:profile-ready') {
    if (timer) clearTimeout(timer);
    readyRef.current = true;
    setState('ready');
   } else if (event.data?.type === 'melife:error') {
    if (timer) clearTimeout(timer);
    readyRef.current = false;
    setState('error');
   }
  }
  window.addEventListener('message',receive);
  return ()=>{if (timer) clearTimeout(timer);window.removeEventListener('message',receive);};
 },[ownerId,nickname,gender,attempt,stableAccountAvatar,load3d]);
 /* eslint-enable react-hooks/set-state-in-effect */
 const poster = posterSrc(displayProfile);
 return <div className="account-avatar-stage" aria-busy={state==='loading'}>
  {load3d&&displayProfile?.id===ownerId&&(state==='loading'||state==='ready')&&<iframe key={`${ownerId}-${attempt}`} ref={frame} title="現在の3Dアバター" src="/unity/FutureCity/index.html?experience=profile" onError={()=>{readyRef.current=false;setState('error');}} />}
  {state==='idle'&&displayProfile?.id===ownerId&&<div className="account-avatar-poster-wrap">
   {poster ? <Image className="account-avatar-poster" src={poster} alt={`${nickname}さんのアバター`} width={256} height={256} sizes="(min-width: 1024px) 260px, 200px" priority />
    : <span className="account-avatar-empty" aria-hidden="true">3D</span>}
   <button type="button" className="account-avatar-load-3d" onClick={()=>{readyRef.current=false;setLoad3d(true);}}>3Dで表示する</button>
  </div>}
  {state==='loading'&&<div className="account-avatar-placeholder" role="status"><span className="account-avatar-loader" aria-hidden="true"/><strong>アバターを読み込み中</strong><p>初回は少し時間がかかります。</p></div>}
  {state==='missing'&&<div className="account-avatar-placeholder"><span className="account-avatar-empty" aria-hidden="true">＋</span><strong>あなたらしい姿を、ここに。</strong><p>このブラウザには、設定済みの<br/>アバターがありません。</p><Link href="/avatar">アバターを作成する →</Link></div>}
  {state==='incomplete'&&<div className="account-avatar-placeholder"><strong>プロフィールを完成させましょう。</strong><p>性別の設定後に、あなたの<br/>アバターを表示できます。</p><Link href="/account/edit">プロフィールを編集する →</Link></div>}
  {state==='error'&&<div className="account-avatar-placeholder"><strong role="alert">アバターを表示できませんでした。</strong><p>通信状態とブラウザの保存設定を<br/>確認して、もう一度お試しください。</p><button type="button" onClick={()=>{readyRef.current=false;setLoad3d(true);setState('loading');setAttempt(value=>value+1);}}>もう一度読み込む ↻</button></div>}
 </div>;
}
