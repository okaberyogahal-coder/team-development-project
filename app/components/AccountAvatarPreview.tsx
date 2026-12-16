"use client";

import {useEffect, useMemo, useRef, useState} from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {resolveAccountAvatar} from '../../shared/account-avatar';
import type {AccountAvatar} from '../../shared/account-avatar-save';
import {isV3Appearance} from '../../shared/avatar-v3';
import {V3_UNIFIED_ASSETS} from '../../shared/avatar-development-assets';
import {previewAccepted} from '../../shared/avatar-v3-preview';
import type {DemoProfile} from '../../shared/demo-profile';

type PreviewState = 'idle' | 'loading' | 'ready' | 'missing' | 'incomplete' | 'error';

const v3BaseIds = new Set(['young-man', 'young-woman', 'middle-aged-man', 'middle-aged-woman', 'elderly-man', 'elderly-woman']);

function posterSrc(profile: DemoProfile | null): string | null {
 if (!profile || !isV3Appearance(profile.appearance)) return null;
 const id = profile.appearance.choice.baseAvatarId;
 return v3BaseIds.has(id) ? `/images/avatar-v3-unified-20261104/base/${id}.webp` : null;
}

export function AccountAvatarPreview({ownerId,nickname,gender,accountAvatar}:{ownerId:string;nickname:string;gender:string|null;accountAvatar:AccountAvatar}) {
 const frame = useRef<HTMLIFrameElement>(null);
 const frameWindow = useRef<{win: Window; quitType: 'miraifu:quit' | 'melife:quit'} | null>(null);
 const readyKeyRef = useRef<string | null>(null);
 const [state,setState] = useState<PreviewState>('idle');
 const [progress,setProgress] = useState<number | null>(null);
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
 /* eslint-disable react-hooks/set-state-in-effect */
 useEffect(()=>{
  if(gender!=='male'&&gender!=='female'){readyKeyRef.current=null;setDisplayProfile(null);setLoad3d(false);setState('incomplete');return;}
  let profile: DemoProfile | null;
  try { profile = resolveAccountAvatar({getItem:key=>window.localStorage.getItem(key)},ownerId,nickname,stableAccountAvatar); }
  catch {
   if (stableAccountAvatar.appearance === null && stableAccountAvatar.version === 0) {
    readyKeyRef.current=null; setDisplayProfile(null); setLoad3d(false); setState('missing'); return;
   }
   readyKeyRef.current=null; setDisplayProfile(null); setLoad3d(false); setState('error'); return;
  }
  if (!profile) { readyKeyRef.current=null; setDisplayProfile(null); setLoad3d(false); setState('missing'); return; }
  setDisplayProfile(profile);
  const v3Appearance = isV3Appearance(profile.appearance) ? profile.appearance : null;
  const shouldLoad3d = Boolean(v3Appearance) || load3d;
  if (!shouldLoad3d) { readyKeyRef.current=null; setState('idle'); return; }
  const currentFrameKey = `${ownerId}-${v3Appearance ? 'v3' : 'legacy'}-${attempt}`;
  const sendV3 = () => {
   if (v3Appearance) {
    frame.current?.contentWindow?.postMessage({type:'miraifu:avatar',revision:1,choice:v3Appearance.choice},window.location.origin);
   }
  };
  const alreadyReady = readyKeyRef.current === currentFrameKey && Boolean(frame.current?.contentWindow);
  if (!alreadyReady) { setState('loading'); setProgress(null); }
  else if (v3Appearance) sendV3();
  else frame.current?.contentWindow?.postMessage({type:'melife:initialize',mode:'profile',profile:{...profile,gender}},window.location.origin);
  const timer = alreadyReady ? undefined : setTimeout(()=>{readyKeyRef.current=null;setState('error');},45000);
  function receive(event:MessageEvent) {
   if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
   if (frame.current?.contentWindow) {
    frameWindow.current = {win: frame.current.contentWindow, quitType: v3Appearance ? 'miraifu:quit' : 'melife:quit'};
   }
   if (v3Appearance) {
    if (event.data?.type === 'miraifu:progress' && typeof event.data.progress === 'number' && Number.isFinite(event.data.progress)) {
     setProgress(Math.max(0, Math.min(100, Math.round(event.data.progress * 100))));
    } else if (event.data?.type === 'miraifu:avatar-ready') {
     sendV3();
     const activeSky = document.documentElement.dataset.sky;
     if (activeSky) frame.current?.contentWindow?.postMessage({type:'miraifu:sky',sky:activeSky},window.location.origin);
    } else if (event.data?.type === 'miraifu:avatar-state' && previewAccepted(event.data, 1, v3Appearance.choice)) {
     if (timer) clearTimeout(timer);
     readyKeyRef.current = currentFrameKey;
     setProgress(100);
     setState('ready');
    } else if (event.data?.type === 'miraifu:error' || event.data?.type === 'melife:error') {
     if (timer) clearTimeout(timer);
     readyKeyRef.current = null;
     setState('error');
    }
    return;
   }
   if (event.data?.type === 'melife:ready') {
    frame.current?.contentWindow?.postMessage({type:'melife:initialize',mode:'profile',profile:{...profile,gender}},window.location.origin);
   } else if (event.data?.type === 'melife:profile-ready') {
    if (timer) clearTimeout(timer);
    readyKeyRef.current = currentFrameKey;
    setState('ready');
   } else if (event.data?.type === 'melife:error') {
    if (timer) clearTimeout(timer);
    readyKeyRef.current = null;
    setState('error');
   }
  }
  window.addEventListener('message',receive);
  return ()=>{if (timer) clearTimeout(timer);window.removeEventListener('message',receive);};
 },[ownerId,nickname,gender,attempt,stableAccountAvatar,load3d]);
 useEffect(()=>{
  return()=>{
   const active=frameWindow.current;
   frameWindow.current=null;
   try{active?.win.postMessage({type:active.quitType},window.location.origin);}catch{/* frame already detached */}
  };
 },[]);
 /* eslint-enable react-hooks/set-state-in-effect */
 const v3Appearance = displayProfile && isV3Appearance(displayProfile.appearance) ? displayProfile.appearance : null;
 const poster = posterSrc(displayProfile);
 const iframeSrc = v3Appearance ? V3_UNIFIED_ASSETS.previewSrc : '/unity/FutureCity/index.html?experience=profile';
 const retryLoad = () => {
  const active = frameWindow.current;
  frameWindow.current = null;
  try { active?.win.postMessage({type: active.quitType}, window.location.origin); } catch { /* ignore */ }
  readyKeyRef.current = null;
  setLoad3d(true);
  setProgress(null);
  setState('loading');
  setAttempt(value => value + 1);
 };
 return <div className="account-avatar-stage" aria-busy={state==='loading'}>
  {(Boolean(v3Appearance) || load3d)&&displayProfile?.id===ownerId&&(state==='loading'||state==='ready')&&<iframe
   key={`${ownerId}-${v3Appearance ? 'v3' : 'legacy'}-${attempt}`}
   ref={frame}
   className={state === 'ready' ? 'account-avatar-frame-ready' : 'account-avatar-frame-booting'}
   title="現在の3Dアバター"
   src={iframeSrc}
   onLoad={()=>{
    const win = frame.current?.contentWindow;
    if (win) frameWindow.current = {win, quitType: v3Appearance ? 'miraifu:quit' : 'melife:quit'};
    if (v3Appearance) {
     win?.postMessage({type:'miraifu:avatar',revision:1,choice:v3Appearance.choice},window.location.origin);
     const activeSky = document.documentElement.dataset.sky;
     if (activeSky) win?.postMessage({type:'miraifu:sky',sky:activeSky},window.location.origin);
    }
   }}
   onError={()=>{readyKeyRef.current=null;setState('error');}}
  />}
  {state==='ready'&&v3Appearance&&<span className="account-avatar-drag-hint" aria-hidden="true">ドラッグで回転</span>}
  {state==='idle'&&displayProfile?.id===ownerId&&<div className="account-avatar-poster-wrap">
   {poster ? <Image className="account-avatar-poster" src={poster} alt={`${nickname}さんのアバター`} width={256} height={256} sizes="(min-width: 1024px) 260px, 200px" priority />
    : <span className="account-avatar-empty" aria-hidden="true">3D</span>}
   <button type="button" className="account-avatar-load-3d" onClick={()=>{readyKeyRef.current=null;setLoad3d(true);}}>3Dで表示する</button>
  </div>}
  {state==='loading'&&<div className="sk-avatar-inline" role="status" aria-busy="true">
   <span className="sr-only">3Dアバターを読み込んでいます…</span>
   {poster ? <Image className="account-avatar-poster account-avatar-poster-loading" src={poster} alt="" width={256} height={256} sizes="(min-width: 1024px) 260px, 200px" priority aria-hidden="true" /> : <>
    <span className="sk-bone sk-silhouette-head" aria-hidden="true" />
    <span className="sk-bone sk-silhouette-body" aria-hidden="true" />
    <span className="sk-bone sk-silhouette-pedestal" aria-hidden="true" />
   </>}
   <div className="sk-avatar-inline-progress" aria-hidden="true">
    <div className="sk-avatar-progress-track">
     <div className="sk-avatar-progress-fill" style={{width: `${progress !== null && progress > 0 ? Math.min(100, progress) : 28}%`}} />
    </div>
    {progress !== null && progress > 0 && progress < 100 && <span className="sk-avatar-inline-caption">{progress}%</span>}
   </div>
  </div>}
  {state==='missing'&&<div className="account-avatar-placeholder"><span className="account-avatar-empty" aria-hidden="true">＋</span><strong>あなたらしい姿を、ここに。</strong><p>このブラウザには、設定済みの<br/>アバターがありません。</p><Link href="/avatar">アバターを作成する →</Link></div>}
  {state==='incomplete'&&<div className="account-avatar-placeholder"><strong>プロフィールを完成させましょう。</strong><p>性別の設定後に、あなたの<br/>アバターを表示できます。</p><Link href="/account/edit">プロフィールを編集する →</Link></div>}
  {state==='error'&&<div className="account-avatar-placeholder"><strong role="alert">アバターを表示できませんでした。</strong><p>通信状態とブラウザの保存設定を<br/>確認して、もう一度お試しください。</p><button type="button" onClick={retryLoad}>もう一度読み込む ↻</button></div>}
 </div>;
}
