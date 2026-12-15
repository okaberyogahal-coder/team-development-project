"use client";
import {useEffect,useRef,useState} from 'react';
import {resolveWorldAvatar} from '../../shared/world-avatar';
import {validAppearance} from '../../shared/demo-profile';
import type {AccountAvatar} from '../../shared/account-avatar-save';

export function UnityExperience({mode}:{mode:'avatar'|'world';accountProfile?:{id:string;nickname:string}|null}) {
 const frame=useRef<HTMLIFrameElement>(null);
 const frameWindow=useRef<Window|null>(null);
 const [error,setError]=useState('');
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  let ready=false,sessionResolved=mode!=='world',ownerId:string|null=null,last='',storageFailed=false;
  let nickname:string|undefined;
  let accountAvatar:AccountAvatar|undefined;
  let fallbackTimer:number|undefined;
  const target=frame;
  frameWindow.current=target.current?.contentWindow??null;
  const safeStorage={getItem:(key:string)=>{try{return localStorage.getItem(key);}catch{return null;}}};
  const initialize=()=>{
   if(!ready||!sessionResolved)return;
   try{
    const profile=resolveWorldAvatar(safeStorage,ownerId,nickname,accountAvatar);
    const key=JSON.stringify([ownerId,profile]);
    if(key===last)return;
    const win=target.current?.contentWindow??frameWindow.current;
    win?.postMessage({type:'melife:initialize',mode,profile},location.origin);
    last=key;
    storageFailed=false;
    setError('');
   }catch{
    storageFailed=true;
    setError('このブラウザに保存されたアバターを読み込めません。保存設定を確認してください。');
   }
  };
  const receive=(event:MessageEvent)=>{
   const win=target.current?.contentWindow??frameWindow.current;
   if(event.origin!==location.origin||event.source!==win)return;
   if(win)frameWindow.current=win;
   if(event.data?.type==='melife:ready'){
    if(ready&&storageFailed)return;
    ready=true;last='';
    if(!storageFailed)setError('');
    const activeSky=document.documentElement.dataset.sky;
    if(activeSky)win?.postMessage({type:'melife:sky',sky:activeSky},location.origin);
    if(sessionResolved)initialize();
    else if(fallbackTimer===undefined){
     fallbackTimer=window.setTimeout(()=>{sessionResolved=true;initialize();},5000);
    }
   }
   if(event.data?.type==='melife:session-header'){
    if(event.data.state&&event.data.state!=='loading'){
     sessionResolved=true;
     if(fallbackTimer!==undefined){window.clearTimeout(fallbackTimer);fallbackTimer=undefined;}
    }
    ownerId=event.data.authenticated===true&&typeof event.data.ownerId==='string'?event.data.ownerId:null;
    nickname=ownerId&&typeof event.data.nickname==='string'&&event.data.nickname ? event.data.nickname : undefined;
    accountAvatar=ownerId ? {
     ownerId,
     appearance:validAppearance(event.data.appearance) ? event.data.appearance : null,
     version:Number.isSafeInteger(event.data.avatarVersion) ? event.data.avatarVersion : 0,
    } : undefined;
    initialize();
   }
   if(event.data?.type==='melife:error')setError('アバターまたはワールドを表示できません。ページを再読み込みしてください。');
  };
  window.addEventListener('message',receive);
  return()=>{
   if(fallbackTimer!==undefined)window.clearTimeout(fallbackTimer);
   window.removeEventListener('message',receive);
   const win=frameWindow.current;
   frameWindow.current=null;
   // Strict Mode reattaches the same iframe immediately. Only quit a discarded player.
   queueMicrotask(()=>{
    if(!win||frameWindow.current===win)return;
    try{win.postMessage({type:'melife:quit'},location.origin);}catch{/* frame already detached */}
   });
  };
 },[mode,attempt]);
 const reloadWorld=()=>{
  const win=frameWindow.current;
  frameWindow.current=null;
  try{win?.postMessage({type:'melife:quit'},location.origin);}catch{/* ignore */}
  setError('');
  setAttempt(n=>n+1);
 };
 return <>
  {error&&<div role="alert" className="unity-error"><span>{error}</span><button type="button" onClick={reloadWorld}>再読み込み</button></div>}
  <iframe key={`${mode}-${attempt}`} ref={frame} className="unity-frame" title={mode==='avatar'?'3Dアバター作成':'ミライフ Unityワールド'} src={`/unity/FutureCity/index.html${mode==='avatar'?'?experience=avatar':''}`} allow="fullscreen; autoplay" allowFullScreen onLoad={()=>{const win=frame.current?.contentWindow??null;frameWindow.current=win;const activeSky=document.documentElement.dataset.sky;if(win&&activeSky)win.postMessage({type:'melife:sky',sky:activeSky},location.origin);}} />
 </>;
}
