"use client";
import {useEffect,useRef,useState} from 'react';
import {resolveWorldAvatar} from '../../shared/world-avatar';
import {validAppearance} from '../../shared/demo-profile';
import type {AccountAvatar} from '../../shared/account-avatar-save';

export function UnityExperience({mode}:{mode:'avatar'|'world';accountProfile?:{id:string;nickname:string}|null}) {
 const frame=useRef<HTMLIFrameElement>(null);
 const [error,setError]=useState('');
 useEffect(()=>{
  let ready=false,sessionResolved=mode!=='world',ownerId:string|null=null,last='';
  let nickname:string|undefined;
  let accountAvatar:AccountAvatar|undefined;
  let fallbackTimer:number|undefined;
  const target=frame;
  const initialize=()=>{
   if(!ready||!sessionResolved)return;
   try{
    const profile=resolveWorldAvatar({getItem:key=>localStorage.getItem(key)},ownerId,nickname,accountAvatar);
    const key=JSON.stringify([ownerId,profile]);
    if(key===last)return;
    target.current?.contentWindow?.postMessage({type:'melife:initialize',mode,profile},location.origin);
    last=key;
   }catch{setError('このブラウザに保存されたアバターを読み込めません。保存設定を確認してください。');}
  };
  const receive=(event:MessageEvent)=>{
   if(event.origin!==location.origin||event.source!==target.current?.contentWindow)return;
   if(event.data?.type==='melife:ready'){
    ready=true;last='';
    if(sessionResolved)initialize();
    else if(fallbackTimer===undefined){
     fallbackTimer=window.setTimeout(()=>{sessionResolved=true;initialize();},1500);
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
   target.current?.contentWindow?.postMessage({type:'melife:quit'},location.origin);
  };
 },[mode]);
 return <>
  {error&&<p role="alert" className="unity-error">{error}</p>}
  <iframe key={mode} ref={frame} className="unity-frame" title={mode==='avatar'?'3Dアバター作成':'ミライフ Unityワールド'} src={`/unity/FutureCity/index.html${mode==='avatar'?'?experience=avatar':''}`} allow="fullscreen; autoplay" allowFullScreen />
 </>;
}
