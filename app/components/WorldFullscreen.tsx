"use client";
import Link from "next/link";
import Image from "next/image";
import {Logo} from "./Logo";
import {PlazaPeople} from "./PlazaPeople";
import {PlazaCallDock} from "./PlazaCallDock";
import {PlazaSpeechBar} from "./PlazaSpeechBar";
import {PlazaWorldHud} from "./PlazaWorldHud";
import {PlazaPhotoOverlay, PlazaQuickTools} from "./PlazaEmotePhoto";
import {setPlazaSkySlot, setPlazaTopCenterNoticeSlot} from "./plaza-hud-slots";
import {useOptionalTutorial} from "./tutorial/TutorialProvider";
import {usePlazaWorld} from './usePlazaWorld';
import {usePlazaCall} from './usePlazaCall';
import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {accountFlowHref} from '../../shared/account-navigation';
import {
 normalizePlazaHostHudState,
 type PlazaHostHudAction,
 type PlazaHostHudState,
} from '../../shared/plaza-hud';
import type {PlazaEmoteId} from '../../shared/plaza-world';

export type SessionHeader={authenticated:boolean;ownerId:string|null;state:string;status:string;avatarId:string|null;busy:boolean;canRetry:boolean;error:string};
const initialHeader:SessionHeader={authenticated:false,ownerId:null,state:'loading',status:'ログイン状態を確認中…',avatarId:null,busy:false,canRetry:false,error:''};
const avatars=['sprout','cat','bear','rabbit','penguin','fox'];

function sameSessionHeader(a:SessionHeader,b:SessionHeader){
 return a.authenticated===b.authenticated&&a.ownerId===b.ownerId&&a.state===b.state&&a.status===b.status&&a.avatarId===b.avatarId&&a.busy===b.busy&&a.canRetry===b.canRetry&&a.error===b.error;
}

export function WorldFullscreen({children,initialSession,navi}:{children:ReactNode;initialSession?:SessionHeader;navi?:ReactNode}) {
 const viewer=useRef<HTMLDivElement>(null);
 const stageRef=useRef<HTMLDivElement>(null);
 const topHudRef=useRef<HTMLDivElement>(null);
 const topRightRef=useRef<HTMLDivElement>(null);
 const bottomHudRef=useRef<HTMLDivElement>(null);
 const cachedFrame=useRef<HTMLIFrameElement|null>(null);
 const button=useRef<HTMLButtonElement>(null);
 const wasFullscreen=useRef(false);
 const pending=useRef(false);
 const [fullscreen,setFullscreen]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [hudState,setHudState]=useState<PlazaHostHudState|null>(null);
 const [worldLoading,setWorldLoading]=useState(false);
 const [photoMode,setPhotoMode]=useState(false);
 const [photoHideLabels,setPhotoHideLabels]=useState(true);
 const [photoCapturing,setPhotoCapturing]=useState(false);
 const [photoFlashSeq,setPhotoFlashSeq]=useState(0);
 const [capturedPhotoUrl,setCapturedPhotoUrl]=useState<string|null>(null);
 const captureTimeoutRef=useRef<number|undefined>(undefined);
 const [session,setSession]=useState<SessionHeader>(()=>{
  if(!initialSession)return initialHeader;
  return {...initialSession,avatarId:initialSession.avatarId&&avatars.includes(initialSession.avatarId)?initialSession.avatarId:null};
 });
 const world = usePlazaWorld(session.ownerId, viewer);
 const tutorial = useOptionalTutorial();
 const reportTutorialEvent = tutorial?.reportEvent;
 const handleSendSpeech = useCallback((text: string) => {
  const result = world?.sendSpeech(text) ?? {ok: false, error: '広場に接続していません。'};
  if (result.ok) reportTutorialEvent?.('plaza-action');
  return result;
 }, [world, reportTutorialEvent]);
 const handleRetryCall = useCallback(() => {
  world?.retryCall();
 }, [world]);
 const handleSpeakersChange = useCallback((ids: string[]) => {
  world?.publishSpeakers(ids);
 }, [world]);
 const call = usePlazaCall({
  roomId: world?.currentRoomId ?? null,
  credentials: world?.callCredentials ?? null,
  unavailable: world?.callUnavailable ?? null,
  onRetryToken: handleRetryCall,
  onSpeakersChange: handleSpeakersChange,
 });
 const getFrame=useCallback(()=>{
  if(cachedFrame.current&&cachedFrame.current.isConnected)return cachedFrame.current;
  cachedFrame.current=viewer.current?.querySelector('iframe')??null;
  return cachedFrame.current;
 },[]);
 const focusCanvas=useCallback(()=>{
  const frame=getFrame();
  if(!frame)return;
  try{
   frame.focus({preventScroll:true});
   frame.contentWindow?.focus();
   frame.contentDocument?.getElementById('unity-canvas')?.focus({preventScroll:true});
  }catch{/* cross-origin guard */}
  frame.contentWindow?.postMessage({type:'melife:focus-canvas'},window.location.origin);
 },[getFrame]);
 const focusCanvasIfWorldActive=useCallback(()=>{
  if(viewer.current?.querySelector('dialog[open], .plaza-hud-scrim, .plaza-photo-preview-scrim'))return;
  focusCanvas();
 },[focusCanvas]);
 const sendHudAction=useCallback((action:PlazaHostHudAction)=>{
  getFrame()?.contentWindow?.postMessage({type:'melife:hud-action',action},window.location.origin);
 },[getFrame]);
 const playEmote=useCallback((emote:PlazaEmoteId)=>{
  getFrame()?.contentWindow?.postMessage({type:'melife:play-emote',emote},window.location.origin);
  world?.sendEmote(emote);
  reportTutorialEvent?.('plaza-action');
 },[getFrame,world,reportTutorialEvent]);
 const openPhotoMode=useCallback(()=>{
  setCapturedPhotoUrl(null);
  setPhotoCapturing(false);
  setPhotoMode(true);
  focusCanvas();
 },[focusCanvas]);
 const exitPhotoMode=useCallback(()=>{
  if(captureTimeoutRef.current!==undefined){window.clearTimeout(captureTimeoutRef.current);captureTimeoutRef.current=undefined;}
  setPhotoMode(false);
  setPhotoCapturing(false);
  setCapturedPhotoUrl(null);
  focusCanvas();
 },[focusCanvas]);
 const capturePhoto=useCallback(()=>{
  if(photoCapturing)return;
  setPhotoCapturing(true);
  setPhotoFlashSeq(n=>n+1);
  getFrame()?.contentWindow?.postMessage({type:'melife:capture-photo',hideWorldLabels:photoHideLabels},window.location.origin);
  if(captureTimeoutRef.current!==undefined)window.clearTimeout(captureTimeoutRef.current);
  captureTimeoutRef.current=window.setTimeout(()=>{
   captureTimeoutRef.current=undefined;
   setPhotoCapturing(false);
  },6000);
 },[getFrame,photoCapturing,photoHideLabels]);
 function sessionCommand(action:'logout'|'retry'){
  getFrame()?.contentWindow?.postMessage({type:'melife:host-session-command',action},window.location.origin);
 }
 useEffect(()=>{
  const root=viewer.current;
  const postOcclusion=()=>{
   const occluded=Boolean(root?.querySelector('dialog[open]'));
   getFrame()?.contentWindow?.postMessage({type:'melife:occluded',occluded},window.location.origin);
  };
  function connect(){
   const win=getFrame()?.contentWindow;
   win?.postMessage({type:'melife:host-session-header'},window.location.origin);
   win?.postMessage({type:'melife:enable-host-hud',enabled:true},window.location.origin);
   postOcclusion();
  }
  function receive(event:MessageEvent){
   if(event.origin!==window.location.origin||event.source!==getFrame()?.contentWindow)return;
   const data=event.data;
   if(data?.type==='melife:ready'){connect();return;}
   if(data?.type==='melife:world-loading'&&typeof data.loading==='boolean'){
    setWorldLoading(data.loading);
    return;
   }
   if(data?.type==='melife:hud-state'){
    const parsed=normalizePlazaHostHudState(data.state);
    if(parsed){setHudState(parsed);setWorldLoading(false);}
    return;
   }
   if(data?.type==='melife:photo-captured'&&typeof data.dataUrl==='string'&&data.dataUrl.startsWith('data:image/png;base64,')){
    if(captureTimeoutRef.current!==undefined){window.clearTimeout(captureTimeoutRef.current);captureTimeoutRef.current=undefined;}
    setPhotoCapturing(false);
    setCapturedPhotoUrl(data.dataUrl);
    reportTutorialEvent?.('plaza-connect');
    return;
   }
   if(data?.type!=='melife:session-header'||typeof data.authenticated!=='boolean'||typeof data.status!=='string'||data.status.length>80||typeof data.busy!=='boolean'||typeof data.canRetry!=='boolean'||typeof data.error!=='string'||data.error.length>200||!['loading','authenticated','guest','unavailable'].includes(data.state))return;
   const ownerId=data.authenticated&&typeof data.ownerId==='string' ? data.ownerId : null;
   const next:SessionHeader={authenticated:data.authenticated,ownerId,state:data.state,status:data.status,avatarId:avatars.includes(data.avatarId)?data.avatarId:null,busy:data.busy,canRetry:data.canRetry,error:data.error};
   setSession(prev=>{
    // Do not clobber an SSR-authenticated header with an early iframe 'loading' placeholder.
    if(next.state==='loading'&&prev.state==='authenticated'&&!next.error)return prev;
    return sameSessionHeader(prev,next)?prev:next;
   });
  }
  function loaded(event:Event){
   if(event.target instanceof HTMLIFrameElement){
    cachedFrame.current=event.target;
    setHudState(null);
    connect();
   }
  }
  window.addEventListener('message',receive);
  root?.addEventListener('load',loaded,true);
  connect();
  return()=>{window.removeEventListener('message',receive);root?.removeEventListener('load',loaded,true);};
 },[getFrame,reportTutorialEvent]);
 useEffect(()=>{
  if(world?.currentRoomId||hudState?.roomId){
   reportTutorialEvent?.('plaza-connect');
  }
 },[world?.currentRoomId,hudState?.roomId,reportTutorialEvent]);
 useEffect(()=>{
  const root=viewer.current;
  if(!root||typeof MutationObserver==='undefined')return;
  let lastOccluded=false;
  const syncOcclusion=()=>{
   const occluded=Boolean(root.querySelector('dialog[open]'));
   if(occluded===lastOccluded)return;
   lastOccluded=occluded;
   getFrame()?.contentWindow?.postMessage({type:'melife:occluded',occluded},window.location.origin);
  };
  const observer=new MutationObserver(syncOcclusion);
  observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
  syncOcclusion();
  return()=>observer.disconnect();
 },[getFrame]);
 useEffect(()=>{
  if(worldLoading)document.documentElement.dataset.plazaLoading='1';
  else delete document.documentElement.dataset.plazaLoading;
  return()=>{delete document.documentElement.dataset.plazaLoading;};
 },[worldLoading]);
 useEffect(()=>{
  if(photoMode)document.documentElement.dataset.plazaPhoto='1';
  else delete document.documentElement.dataset.plazaPhoto;
  getFrame()?.contentWindow?.postMessage({type:'melife:photo-mode',active:photoMode,hideWorldLabels:photoHideLabels},window.location.origin);
  return()=>{delete document.documentElement.dataset.plazaPhoto;};
 },[photoMode,photoHideLabels,getFrame]);
 useEffect(()=>{
  return()=>{
   if(captureTimeoutRef.current!==undefined)window.clearTimeout(captureTimeoutRef.current);
  };
 },[]);
 useEffect(()=>{
  const MOVE_CODES=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyQ','KeyE','KeyR']);
  function onFocusRequest(){
   focusCanvasIfWorldActive();
  }
  function onKeyDown(event:KeyboardEvent){
   if(event.defaultPrevented||event.isComposing||event.metaKey||event.ctrlKey||event.altKey)return;
   if(!MOVE_CODES.has(event.code))return;
   const target=event.target;
   if(target instanceof HTMLElement){
    if(target.isContentEditable)return;
    const tag=target.tagName;
    if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT')return;
   }
   focusCanvasIfWorldActive();
  }
  window.addEventListener('melife:focus-plaza-canvas',onFocusRequest);
  window.addEventListener('keydown',onKeyDown);
  return()=>{
   window.removeEventListener('melife:focus-plaza-canvas',onFocusRequest);
   window.removeEventListener('keydown',onKeyDown);
  };
 },[focusCanvasIfWorldActive]);
 useEffect(()=>{
  function changed(){
   const active=document.fullscreenElement===viewer.current;
   if(wasFullscreen.current&&!active)button.current?.focus();
   wasFullscreen.current=active;
   setFullscreen(active);
  }
  document.addEventListener('fullscreenchange',changed);
  return()=>document.removeEventListener('fullscreenchange',changed);
 },[]);
 useEffect(()=>{
  const stage=stageRef.current;
  if(!stage)return;
  const syncTutorialBounds=()=>{
   const stageRect=stage.getBoundingClientRect();
   const topEl=topHudRef.current;
   const topRect=topEl?.getBoundingClientRect();
   const topRightRect=topRightRef.current?.getBoundingClientRect();
   const bottomRect=bottomHudRef.current?.getBoundingClientRect();
   const cardReserve=stageRect.width<=1180 ? 282 : 318;
   const cardLeft=stageRect.right-cardReserve;
   const centerEl=topEl?.querySelector('.world-hud-top-center');
   let centerCollidesRight=false;
   if(centerEl){
    for(const child of Array.from(centerEl.querySelectorAll('.melife-sky-dock, .world-call-bar, .plaza-hud-guide, .world-ws-toast'))){
     const r=child.getBoundingClientRect();
     if(r.width>0 && r.height>0 && r.right+10>cardLeft){
      centerCollidesRight=true;
      break;
     }
    }
   }
   const safeAnchorBottom=!centerCollidesRight && stageRect.width>=1020
    ? Math.max(stageRect.top+10, topRightRect?.bottom ?? stageRect.top+10)
    : Math.max(stageRect.top+10, topRect?.bottom ?? stageRect.top+10);
   const tutorialTop=Math.round(safeAnchorBottom+8);
   const naviRect=bottomHudRef.current?.querySelector('.world-navi-trigger')?.getBoundingClientRect();
   const dockRect=bottomHudRef.current?.querySelector('.plaza-hud-dock')?.getBoundingClientRect();
   const bottomCeiling=bottomRect ? bottomRect.top : stageRect.bottom;
   let tutorialRight=Math.round(Math.min(16, Math.max(10, stageRect.width*0.014)));
   let effectiveCeiling=bottomCeiling;
   if(naviRect && bottomCeiling-tutorialTop<112){
    tutorialRight=Math.round(stageRect.right-naviRect.left+10);
    effectiveCeiling=dockRect ? dockRect.top : stageRect.bottom-10;
   }
   const maxHeight=Math.max(48, Math.round(effectiveCeiling-tutorialTop-8));
   document.documentElement.style.setProperty('--plaza-tutorial-top', `${tutorialTop}px`);
   document.documentElement.style.setProperty('--plaza-tutorial-right', `${tutorialRight}px`);
   document.documentElement.style.setProperty('--plaza-tutorial-max-h', `${maxHeight}px`);
  };
  syncTutorialBounds();
  const observer=typeof ResizeObserver!=='undefined' ? new ResizeObserver(syncTutorialBounds) : null;
  observer?.observe(stage);
  if(topHudRef.current)observer?.observe(topHudRef.current);
  if(topRightRef.current)observer?.observe(topRightRef.current);
  if(bottomHudRef.current)observer?.observe(bottomHudRef.current);
  const mut=typeof MutationObserver!=='undefined' && topHudRef.current
   ? new MutationObserver(syncTutorialBounds)
   : null;
  if(topHudRef.current)mut?.observe(topHudRef.current,{childList:true,subtree:true});
  window.addEventListener('resize',syncTutorialBounds);
  window.visualViewport?.addEventListener('resize',syncTutorialBounds);
  return()=>{
   observer?.disconnect();
   mut?.disconnect();
   window.removeEventListener('resize',syncTutorialBounds);
   window.visualViewport?.removeEventListener('resize',syncTutorialBounds);
   document.documentElement.style.removeProperty('--plaza-tutorial-top');
   document.documentElement.style.removeProperty('--plaza-tutorial-right');
   document.documentElement.style.removeProperty('--plaza-tutorial-max-h');
  };
 },[worldLoading, hudState?.panel, hudState?.guide.active, world?.currentRoomId, world?.status]);
 async function toggle(){
  if(pending.current||!viewer.current)return;
  setError('');
  if(typeof viewer.current.requestFullscreen!=='function'){
   setError('このブラウザは全画面表示に対応していません。');return;
  }
  pending.current=true;setBusy(true);
  try{
   if(document.fullscreenElement===viewer.current)await document.exitFullscreen();
   else {
    await viewer.current.requestFullscreen();
    const frame=viewer.current.querySelector('iframe');
    frame?.contentDocument?.getElementById('unity-canvas')?.focus({preventScroll:true});
   }
  }catch{setError('全画面表示を切り替えられませんでした。もう一度お試しください。');}
  finally{pending.current=false;setBusy(false);}
 }
 return <div ref={viewer} className={`world-viewer${photoMode ? ' is-photo-mode' : ''}`}>
  <header className="world-viewer-toolbar">
   <h1 className="sr-only">ミライフ ワールド</h1>
   <Logo priority/>
   <div className="world-session-name" role="status" title={session.status}>
    {session.state==='loading' ? (
     <span className="sk-session-bar-pill" aria-busy="true">
      <span className="sr-only">{session.status}</span>
      <span className="sk-bone is-circle" style={{width: 22, height: 22}} aria-hidden="true" />
      <span className="sk-bone is-pill" style={{width: 112, height: 15}} aria-hidden="true" />
     </span>
    ) : (
     <>
      {session.avatarId&&<Image src={`/images/icons/${session.avatarId}.svg`} alt="" width={24} height={24} unoptimized/>}
      <span>{session.status}</span>
     </>
    )}
   </div>
   <nav aria-label="ワールドの操作">
    {session.authenticated&&<button type="button" className="world-header-control" disabled={session.busy} onClick={()=>sessionCommand('logout')}>{session.busy?'ログアウト中…':'ログアウト'}</button>}
    <Link className="world-header-control" href="/materials">教材</Link>
    <Link className="world-header-control" href="/materials/manage">教える</Link>
    <Link className="world-header-control" href="/">TOPへ戻る</Link>
    <Link className="world-header-control" href={session.authenticated?'/account':accountFlowHref('/login', 'plaza')}>{session.authenticated?'マイページ':'ログインする'}</Link>
    <button className="world-header-control world-fullscreen-control" ref={button} type="button" onClick={toggle} disabled={busy} aria-pressed={fullscreen} title={fullscreen?'全画面表示を解除（Escでも解除できます）':'ワールドを全画面で表示'}>{fullscreen?'元に戻す':'全画面表示'}</button>
   </nav>
  </header>
  {session.error&&<div className="world-session-error"><p role="alert">{session.error}</p>{session.canRetry&&<button type="button" onClick={()=>sessionCommand('retry')}>再確認</button>}</div>}
  {error&&<p className="unity-error" role="alert">{error}</p>}
  <div ref={stageRef} className="world-stage">
   {children}
   <PlazaWorldHud
    state={hudState}
    inRoom={Boolean(world?.currentRoomId)}
    onAction={sendHudAction}
    onFocusCanvas={focusCanvas}
    topHudRef={topHudRef}
    topRightRef={topRightRef}
    bottomHudRef={bottomHudRef}
    topCenterExtras={
     <>
      <div ref={setPlazaSkySlot} className="world-hud-sky-slot" />
      {world?.currentRoomId && (
       <PlazaCallDock
        roomId={world.currentRoomId}
        roomCount={world.roomCounts[world.currentRoomId] ?? 1}
        call={call}
        onLeaveRoom={world.leaveRoom}
        onFocusCanvas={focusCanvasIfWorldActive}
       />
      )}
      {world?.status && (
       <div className={`world-ws-toast world-ws-toast-${world.statusTone}`} role="status">
        <span>{world.status}</span>
        {world.canReconnect && <button type="button" onClick={()=>{world.reconnect();focusCanvasIfWorldActive();}}>{world.reconnectLabel}</button>}
       </div>
      )}
      <div ref={setPlazaTopCenterNoticeSlot} className="world-hud-notice-slot" />
     </>
    }
    topRightSlot={
     session.ownerId&&!worldLoading ? (
      <PlazaPeople
       key={session.ownerId}
       ownerId={session.ownerId}
       liveIds={world?.ids}
       kicked={world?.kicked}
       selection={world?.selection}
       highFive={world?.highFive}
       inRoom={Boolean(world?.currentRoomId)}
       onFocusCanvas={focusCanvasIfWorldActive}
      />
     ) : null
    }
    bottomLeftSlot={
     <>
      {session.ownerId&&world&&!worldLoading&&hudState?.panel!=='Intro'&&(
       <PlazaSpeechBar
        currentRoomId={world.currentRoomId}
        speechLog={world.speechLog}
        sendSpeech={handleSendSpeech}
        focusCanvas={focusCanvas}
       />
      )}
      {hudState?.panel==='None'&&!photoMode&&(
       <PlazaQuickTools
        onEmote={playEmote}
        onOpenPhotoMode={openPhotoMode}
        onFocusCanvas={focusCanvas}
       />
      )}
     </>
    }
    bottomRightSlot={navi}
   />
   {photoMode&&(
    <PlazaPhotoOverlay
     hideWorldLabels={photoHideLabels}
     capturing={photoCapturing}
     flashSeq={photoFlashSeq}
     capturedUrl={capturedPhotoUrl}
     onToggleLabels={()=>setPhotoHideLabels(prev=>!prev)}
     onEmote={playEmote}
     onCapture={capturePhoto}
     onClearCapture={()=>setCapturedPhotoUrl(null)}
     onExit={exitPhotoMode}
     onFocusCanvas={focusCanvas}
    />
   )}
  </div>
 </div>;
}
