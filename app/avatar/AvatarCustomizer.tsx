'use client';

import { LEGACY_AVATAR_ASSETS, type AvatarAssetProfile } from '../../shared/avatar-development-assets';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  AvatarChoice,
  DEFAULT_AVATAR_CHOICE,
  AVATAR_OPTIONS,
  COLOR_PALETTE,
  COSTUME_OPTIONS,
  SKIN_COLORS,
  restoreAvatarChoice,
  LEGACY_BASE_AVATAR_ID,
} from '../../shared/avatar-types';

import { getAvatarCandidates, getAllAvatarCandidates, type AvatarGenderState } from '../../shared/avatar-candidates';
import { avatarPartThumbnail } from '../../shared/avatar-thumbnails';
import {resolveAccountAvatar} from '../../shared/account-avatar';
import {isV3Appearance,v3Fingerprint} from '../../shared/avatar-v3';
import {readV3Draft,writeV3Draft} from '../../shared/avatar-v3-storage';
import {AvatarSaveError,saveAvatar,type AccountAvatar} from '../../shared/account-avatar-save';
import {previewAccepted} from '../../shared/avatar-v3-preview';
import { readAvatarCatalog } from '../../shared/avatar-catalog';
import { CelebrationBurst } from '../components/cinematic/CelebrationBurst';

function HatIcon({ value }: { value: number }) {
  return (
    <svg className="avatar-part-image avatar-hat-icon" viewBox="0 0 96 96" aria-hidden="true">
      {value === -1 && (
        <>
          <circle cx="48" cy="48" r="24" fill="none" stroke="#94a3b8" strokeWidth="5" />
          <line x1="31" y1="65" x2="65" y2="31" stroke="#94a3b8" strokeWidth="5" strokeLinecap="round" />
        </>
      )}
      {value === 0 && (
        <>
          <path d="M24 54 C26 30, 70 30, 72 54 Z" fill="#3b82f6" />
          <rect x="26" y="48" width="44" height="7" rx="3" fill="#1d4ed8" />
          <ellipse cx="48" cy="57" rx="34" ry="8" fill="#60a5fa" />
        </>
      )}
      {value === 1 && (
        <>
          <path d="M22 58 C22 30, 74 30, 74 58 Z" fill="#0ea5e9" />
          <rect x="18" y="54" width="60" height="10" rx="5" fill="#0369a1" />
          <circle cx="48" cy="34" r="6" fill="#e0f2fe" />
        </>
      )}
      {value === 2 && (
        <>
          <path d="M24 58 C24 32, 72 32, 72 58 Z" fill="#f97316" />
          <path d="M20 58 Q48 68 76 58 L74 50 Q48 58 22 50 Z" fill="#c2410c" />
          <rect x="34" y="38" width="28" height="10" rx="5" fill="#fef3c7" />
        </>
      )}
      {value === 3 && (
        <>
          <path d="M20 56 C24 28, 72 28, 76 56 Z" fill="#10b981" />
          <path d="M32 34 L48 22 L64 34" fill="none" stroke="#047857" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="20" y="53" width="56" height="9" rx="4.5" fill="#047857" />
        </>
      )}
    </svg>
  );
}

function AvatarPartThumbnail({ slot, value, baseAvatarId, headImageRoot }: { slot: string; value: number; baseAvatarId: string; headImageRoot?: string }) {
  if (slot === 'hat') {
    return <><HatIcon value={value} /><span className="avatar-option-check" aria-hidden="true">✓</span></>;
  }
  const src = avatarPartThumbnail(slot, value, baseAvatarId, headImageRoot);
  return <><Image className={`avatar-part-image ${slot === 'costume' ? 'avatar-costume-image' : ''}`} src={src} alt="" width={slot === 'costume' ? 384 : 256} height={slot === 'costume' ? 512 : 256} loading="lazy" decoding="async" unoptimized /><span className="avatar-option-check" aria-hidden="true">✓</span></>;
}

function hairLabel(value: number, label: string, baseAvatarId: string) {
  if (value > 1) return label;
  if (baseAvatarId === 'young-woman') return ['ウェーブロング', 'すっきりロング'][value];
  if (baseAvatarId === 'middle-aged-woman') return ['ウェーブボブ', 'すっきりボブ'][value];
  return label;
}

const HEAD_FOCUS_TABS = new Set(['hair', 'face', 'hat', 'glasses', 'accessories']);

export function AvatarCustomizer({
  genderState = { status: 'unconnected' },
  assets = LEGACY_AVATAR_ASSETS,
  initialPreviewAvailable = null,
  allCandidatesMode = false,
  showModelFilter = false,
  initialGenderFilter = 'all',
  saveToAccount = false,
  ownerId, accountAvatar = null,
}: {
  ownerId:string;
  accountAvatar?:AccountAvatar|null;
  genderState?: AvatarGenderState;
  assets?: AvatarAssetProfile;
  initialPreviewAvailable?: boolean | null;
  allCandidatesMode?: boolean;
  showModelFilter?: boolean;
  initialGenderFilter?: 'all' | 'male' | 'female';
  saveToAccount?: boolean;
}) {
  const saveLabel = saveToAccount ? '変更を保存' : '保存して広場に入る';
  const [genderFilter, setGenderFilter] = useState<'all' | 'male' | 'female'>(initialGenderFilter);
  const effectiveAllCandidates = showModelFilter ? genderFilter === 'all' : allCandidatesMode;
  const effectiveGenderState: AvatarGenderState = showModelFilter && genderFilter !== 'all'
    ? { status: 'ready', gender: genderFilter, source: 'selection' }
    : genderState;
  const candidates = effectiveAllCandidates ? getAllAvatarCandidates() : getAvatarCandidates(effectiveGenderState);
  const initialCandidateId = candidates[0]?.id;
  const initialDefaultPending = useRef(assets.id !== 'legacy');
  const userEditedRef = useRef(false);
  const router = useRouter();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const iframeWindowRef = useRef<Window | null>(null);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [previewError, setPreviewError] = useState(false);
  const [cameraFocus, setCameraFocus] = useState<'full' | 'head'>('full');
  const [versionConflict, setVersionConflict] = useState(false);
  const [activeTab, setActiveTab] = useState<'outerwear' | 'pants' | 'hair' | 'face' | 'shoes' | 'hat' | 'accessories' | 'glasses' | 'colors' | 'costume'>('outerwear');
  const [{choice,revision,hatPage,accessoryPage},setSelection] = useState(() => ({
    choice:{...DEFAULT_AVATAR_CHOICE,baseAvatarId:initialCandidateId || 'young-man',face:2},revision:0,hatPage:0,accessoryPage:0,
  }));
  const setHatPage = (updater: (page: number) => number) => setSelection(previous => ({...previous, hatPage: updater(previous.hatPage)}));
  const setAccessoryPage = (updater: (page: number) => number) => setSelection(previous => ({...previous, accessoryPage: updater(previous.accessoryPage)}));
  const setChoice = (next:AvatarChoice|((previous:AvatarChoice)=>AvatarChoice), markUserEdited = true) => {
    initialDefaultPending.current = false;
    if (markUserEdited) userEditedRef.current = true;
    setSelection(previous => {
      const resolved = typeof next === 'function' ? next(previous.choice) : next;
      const nextHat = resolved.hat ?? -1;
      const nextAccessory = resolved.accessory ?? -1;
      return {
        choice: resolved,
        revision: previous.revision + 1,
        hatPage: nextHat !== (previous.choice.hat ?? -1) ? (nextHat >= 2 ? 1 : 0) : previous.hatPage,
        accessoryPage: nextAccessory !== (previous.choice.accessory ?? -1) ? (nextAccessory >= 2 ? 1 : 0) : previous.accessoryPage,
      };
    });
  };
  const [catalogReceived, setCatalogReceived] = useState(false);
  const [skinColorSupported, setSkinColorSupported] = useState(false);
  const [models, setModels] = useState<{ id: string; defaults: AvatarChoice }[]>([]);
  const [partCounts, setPartCounts] = useState<Record<string, number>>({ body: 1, face: 3, hair: 3, outerwear: 3, pants: 3, shoes: 3, glasses: 2, accessory: 5, hat: 4, costume: 2 });
  const [step, setStep] = useState<1 | 2>(1);
  const [notice, setNotice] = useState('');
  const [saveError, setSaveError] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [hasPreviewBuild, setHasPreviewBuild] = useState<boolean | null>(initialPreviewAvailable);

  const selectGenderFilter = (next: 'all' | 'male' | 'female') => {
    setGenderFilter(next);
    try {
      const url = new URL(window.location.href);
      if (next === 'all') url.searchParams.delete('avatarGenderFixture');
      else url.searchParams.set('avatarGenderFixture', next);
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    } catch { /* ignore history errors */ }
  };

  const applyCameraFocus = (zone: 'full' | 'head') => {
    setCameraFocus(zone);
    iframeRef.current?.contentWindow?.postMessage({ type: 'miraifu:camera-focus', zone }, window.location.origin);
  };

  const resetPreviewView = () => {
    iframeRef.current?.contentWindow?.postMessage({ type: 'miraifu:reset-view' }, window.location.origin);
  };

  const reloadPreview = () => {
    const win = iframeRef.current?.contentWindow ?? iframeWindowRef.current;
    try { win?.postMessage({ type: 'miraifu:quit' }, window.location.origin); } catch { /* ignore */ }
    setPreviewError(false);
    setCatalogReceived(false);
    setAck(null);
    setNotice('');
    setPreviewAttempt(n => n + 1);
  };

  const retryPreviewBuildCheck = () => {
    setHasPreviewBuild(null);
    fetch(assets.previewSrc, { method: 'HEAD' })
      .then(res => {
        if (res.ok) { setHasPreviewBuild(true); setPreviewAttempt(n => n + 1); }
        else setHasPreviewBuild(false);
      })
      .catch(() => setHasPreviewBuild(false));
  };

  const current = useRef({choice, revision:0});
  const frameEpoch=useRef(0);
  const lifecycle=useRef({active:false,generation:0,identityChanged:false});
  const [sessionChanged,setSessionChanged]=useState(false);
  useEffect(()=>{
    const state=lifecycle.current;state.active=true;state.generation++;
    const invalidate=()=>{state.generation++;};
    const markIdentityChanged=()=>{invalidate();state.identityChanged=true;setSessionChanged(true);setNotice('ログイン状態が変わりました。再度ログインしてください。');};
    const verifyAuth=async()=>{
      try{
        const res=await fetch('/api/unity/session',{cache:'no-store'});
        if(!state.active)return;
        if(!res.ok){markIdentityChanged();return;}
        const data=await res.json() as {authenticated?:boolean;profile?:{userId?:string}|null};
        if(!state.active)return;
        if(!data.authenticated||data.profile?.userId!==ownerId){markIdentityChanged();}
      }catch{
        // Transient network issue while checking auth broadcast; final save still verifies on the server.
      }
    };
    let channel:BroadcastChannel|undefined;
    try{channel=new BroadcastChannel('melife-auth');channel.addEventListener('message',event=>{if(event.data==='changed'){invalidate();void verifyAuth();}});}catch{/* The final server check remains required. */}
    return()=>{state.active=false;invalidate();channel?.close();};
  },[ownerId]);
  const [ack, setAck] = useState<{revision:number; fingerprint:string} | null>(null);
  const [saving, setSaving] = useState(false);
  const [celebratingSave, setCelebratingSave] = useState(false);
  const [celebrateTick, setCelebrateTick] = useState(0);
  const savingRef=useRef(false);
  const [accountVersion,setAccountVersion]=useState(accountAvatar?.version??0);
  const confirmed = !sessionChanged && ack?.revision === revision && ack.fingerprint === v3Fingerprint(choice);

  const accountAvatarOwner = accountAvatar?.ownerId ?? null;
  const accountAvatarVersion = accountAvatar?.version ?? 0;
  const serializedAccountAppearance = accountAvatar ? JSON.stringify(accountAvatar.appearance) : '';
  const stableAccountAvatar = useMemo<AccountAvatar | null>(
    () => accountAvatarOwner ? {
      ownerId: accountAvatarOwner,
      version: accountAvatarVersion,
      appearance: serializedAccountAppearance === 'null' || !serializedAccountAppearance ? null : JSON.parse(serializedAccountAppearance),
    } : null,
    [accountAvatarOwner, accountAvatarVersion, serializedAccountAppearance],
  );

  useEffect(() => {
    const restore = window.setTimeout(() => {
      setAccountVersion(stableAccountAvatar?.version??0);
      let previous = stableAccountAvatar?.appearance ?? null;
      let draft: AvatarChoice | null = null;
      try {
        previous = resolveAccountAvatar({getItem:key=>localStorage.getItem(key)},ownerId,undefined,stableAccountAvatar)?.appearance ?? null;
        draft = readV3Draft(localStorage,ownerId,stableAccountAvatar?.version);
      } catch { setSaveError(true); }
      const restored = draft ?? (isV3Appearance(previous) ? previous.choice : null);
      if(restored){initialDefaultPending.current=false;setChoice(restored,false);setStep(2);}
      else if(previous) setNotice('以前のアバターは保存されています。新しい外見は保存すると反映されます。');
      setHydrated(true);
    },0);
    fetch(assets.previewSrc,{method:'HEAD'})
      .then(res=>{if(res.ok)setHasPreviewBuild(true);else if(res.status===404)setHasPreviewBuild(false);else if(initialPreviewAvailable===null)setHasPreviewBuild(false);})
      .catch(()=>{if(initialPreviewAvailable===null)setHasPreviewBuild(false);});
    return ()=>window.clearTimeout(restore);
  },[ownerId,assets.previewSrc,stableAccountAvatar,initialPreviewAvailable]);

  useEffect(() => {
    current.current={choice,revision};
    if(!hydrated)return;
    let warningTimer:number|undefined;
    try{if(userEditedRef.current&&revision>0&&!lifecycle.current.identityChanged)writeV3Draft(localStorage,ownerId,choice,stableAccountAvatar?accountVersion:undefined);}catch{warningTimer=window.setTimeout(()=>setSaveError(true),0);}
    iframeRef.current?.contentWindow?.postMessage({type:'miraifu:avatar',...current.current},window.location.origin);
    return ()=>{window.clearTimeout(warningTimer);};
  },[choice,revision,hydrated,ownerId,hasPreviewBuild,stableAccountAvatar,accountVersion]);

  useEffect(() => {
    if (!hydrated || !hasPreviewBuild || catalogReceived || previewError) return;
    const timeout = window.setTimeout(() => {
      setPreviewError(true);
      setNotice('3Dプレビューの読み込みに時間がかかっています。再読み込みをお試しください。');
    }, 45_000);
    return () => window.clearTimeout(timeout);
  }, [hydrated, hasPreviewBuild, catalogReceived, previewError, previewAttempt]);

  useEffect(() => {
    if(!hydrated)return;
    const send = () => iframeRef.current?.contentWindow?.postMessage({type:'miraifu:avatar',...current.current},window.location.origin);
    const receive = (event:MessageEvent) => {
      const win=iframeRef.current?.contentWindow??iframeWindowRef.current;
      if(event.origin!==window.location.origin||event.source!==win)return;
      if(win)iframeWindowRef.current=win;
      if(event.data?.type==='miraifu:avatar-ready'){setPreviewError(false);send();const activeSky=document.documentElement.dataset.sky;if(activeSky)iframeRef.current?.contentWindow?.postMessage({type:'miraifu:sky',sky:activeSky},window.location.origin);}
      if(event.data?.type==='miraifu:error'){
        setAck(null);
        setPreviewError(true);
        setNotice('3Dプレビューの起動に失敗しました。再読み込みをお試しください。');
      }
      if(event.data?.type==='miraifu:avatar-state'){
        if(previewAccepted(event.data,current.current.revision,current.current.choice)){
          setPreviewError(false);
          const nextRev=current.current.revision;
          const nextFp=v3Fingerprint(current.current.choice);
          setAck(prev=>prev&&prev.revision===nextRev&&prev.fingerprint===nextFp?prev:{revision:nextRev,fingerprint:nextFp});
        }
      }
      if(event.data?.type==='miraifu:avatar-catalog'){
        const catalog=readAvatarCatalog(event.data.catalog);if(!catalog)return;
        setCatalogReceived(true);setModels(catalog.models);setPartCounts(catalog.partCounts);setSkinColorSupported(catalog.skinColorSupported);
        if(initialDefaultPending.current){
          const first=catalog.models.find(model=>model.id===initialCandidateId)??catalog.models[0];
          if(first){initialDefaultPending.current=false;setChoice(first.defaults,false);}
        }
      }
    };
    window.addEventListener('message',receive);
    iframeRef.current?.contentWindow?.postMessage({type:'miraifu:catalog-request'},window.location.origin);
    return ()=>{window.removeEventListener('message',receive);};
  },[hydrated,initialCandidateId,hasPreviewBuild]);
  useEffect(()=>{
    return()=>{
      const win=iframeWindowRef.current;
      iframeWindowRef.current=null;
      try{win?.postMessage({type:'miraifu:quit'},window.location.origin);}catch{/* frame already detached */}
    };
  },[]);

  const updateChoice = (updates:Partial<AvatarChoice>) => {setAck(null);setChoice(prev=>({...prev,...updates}));};
  const changeStep = (next:1|2) => {
    setStep(next);
    applyCameraFocus(next === 1 ? 'full' : HEAD_FOCUS_TABS.has(activeTab) ? 'head' : 'full');
    requestAnimationFrame(()=>document.getElementById('avatar-step-title')?.focus());
  };
  const selectTab = (tab: typeof activeTab) => {
    setActiveTab(tab);
    applyCameraFocus(HEAD_FOCUS_TABS.has(tab) ? 'head' : 'full');
  };
  const handleSave = async () => {
    if(!confirmed||savingRef.current)return;
    const targetHref = saveToAccount ? '/account?avatarUpdated=1' : '/plaza';
    router.prefetch(targetHref);
    const submitted={...current.current,epoch:frameEpoch.current,generation:lifecycle.current.generation};savingRef.current=true;setSaving(true);
    try{
      const response=await fetch('/api/unity/session',{cache:'no-store'});
      const session=await response.json();
      if(!lifecycle.current.active)return;
      if(submitted.generation!==lifecycle.current.generation||lifecycle.current.identityChanged)throw new Error('ログイン状態が変わりました。再度ログインしてください。');
      if(!response.ok||!session.authenticated||session.profile?.userId!==ownerId)throw new Error('ログイン状態が変わりました。再度ログインしてください。');
      if(submitted.epoch!==frameEpoch.current||submitted.revision!==current.current.revision||v3Fingerprint(submitted.choice)!==v3Fingerprint(current.current.choice))throw new Error('変更後のプレビューを確認してから、もう一度お試しください。');
      const saved=await saveAvatar(ownerId,{version:3,assetProfile:'v3-unified-20261104',choice:submitted.choice},accountVersion);
      if(!lifecycle.current.active)return;
      setAccountVersion(saved.version);
      setVersionConflict(false);
      if(submitted.generation!==lifecycle.current.generation||lifecycle.current.identityChanged)throw new Error('外見は保存されました。ログイン状態を確認してから、もう一度開いてください。');
      setCelebratingSave(true);
      setCelebrateTick(tick => tick + 1);
      applyCameraFocus('full');
      iframeRef.current?.contentWindow?.postMessage({type:'miraifu:celebrate'},window.location.origin);
      await new Promise(resolve => window.setTimeout(resolve, 1450));
      if (!lifecycle.current.active) return;
      router.push(targetHref);
      router.refresh();
    }catch(error){
      if(lifecycle.current.active){
        if(error instanceof AvatarSaveError&&error.status===409){
          setVersionConflict(true);
          try{
            const latestRes=await fetch('/api/account/avatar',{cache:'no-store'});
            if(latestRes.ok){
              const latest=await latestRes.json() as {ownerId?:string;version?:number};
              if(lifecycle.current.active&&latest.ownerId===ownerId&&typeof latest.version==='number'&&Number.isSafeInteger(latest.version)){
                setAccountVersion(latest.version);
                setVersionConflict(false);
                try{writeV3Draft(localStorage,ownerId,current.current.choice,latest.version);}catch{/* ignore storage error */}
                setNotice('別の画面で外見が更新されていました。最新バージョンに同期したため、この内容で保存し直すにはもう一度保存ボタンを押してください。');
                setSaving(false);
                return;
              }
            }
          }catch{/* fallback to conflict notice */}
        }
        setNotice(error instanceof Error?error.message:'保存できませんでした。もう一度お試しください。');
        setSaving(false);
      }
    }
    finally{savingRef.current=false;}
  };

  const unsupportedModel = hydrated && catalogReceived && (assets.id !== 'legacy' || choice.baseAvatarId !== LEGACY_BASE_AVATAR_ID) && !models.some(model => model.id === choice.baseAvatarId);
  const standardModel = models.find(model => model.id === initialCandidateId) ?? models[0];
  const standardModelId = assets.id === 'legacy' ? LEGACY_BASE_AVATAR_ID : standardModel?.id;
  const unsupportedParts = hydrated && catalogReceived && Object.entries(partCounts).some(([key, count]) => typeof choice[key as keyof AvatarChoice] === 'number' && Number(choice[key as keyof AvatarChoice]) >= count);
  const settingsNotice = unsupportedModel ? 'このアバターをプレビューに表示できません。設定は保持しています。'
    : unsupportedParts ? '一部のパーツをプレビューに表示できません。設定は保持しています。' : notice;

  // プリセット
  const applyPreset = (presetName: string) => {
    if (presetName === 'casual') {
      updateChoice({
        costume: -1,
        outerwear: 0,
        pants: 0,
        hair: 0,
        topColor: '#2563EB',
        pantsColor: '#627B99',
        hairColor: '#60412E',
        glasses: -1,
        accessory: -1,
        hat: -1,
      });
    } else if (presetName === 'chic') {
      updateChoice({
        costume: -1,
        outerwear: 2,
        pants: 1,
        hair: 1,
        topColor: '#374151',
        pantsColor: '#111827',
        hairColor: '#1C1917',
        glasses: 0,
        accessory: -1,
        hat: -1,
      });
    } else if (presetName === 'active') {
      updateChoice({
        costume: -1,
        outerwear: 1,
        pants: 0,
        hair: 0,
        topColor: '#EA580C',
        pantsColor: '#1E293B',
        hairColor: '#8B7355',
        glasses: -1,
        accessory: 1, // イヤホン
        hat: -1,
      });
    }
  };

  const currentModeLabel = genderFilter === 'male'
    ? '男性用（若者・大人・シニア）'
    : genderFilter === 'female'
      ? '女性用（若者・大人・シニア）'
      : '男女6体';

  return (
    <>
      <CelebrationBurst trigger={celebrateTick} />
      {showModelFilter && (
        <div className="avatar-v3-nav-banner">
          <span className="avatar-v3-nav-desc">表示するモデル：{currentModeLabel}</span>
          <div className="avatar-v3-nav-links" role="group" aria-label="アバターの表示">
            <button type="button" className={`avatar-v3-pill ${genderFilter === 'all' ? 'active' : ''}`} aria-pressed={genderFilter === 'all'} onClick={() => selectGenderFilter('all')}>全6体</button>
            <button type="button" className={`avatar-v3-pill ${genderFilter === 'male' ? 'active' : ''}`} aria-pressed={genderFilter === 'male'} onClick={() => selectGenderFilter('male')}>男性</button>
            <button type="button" className={`avatar-v3-pill ${genderFilter === 'female' ? 'active' : ''}`} aria-pressed={genderFilter === 'female'} onClick={() => selectGenderFilter('female')}>女性</button>
          </div>
        </div>
      )}
    <main className="avatar-main-container" aria-busy={!hydrated}>
      <nav className="avatar-steps" aria-label="アバター作成のステップ">
        <span aria-current={step === 1 ? 'step' : undefined}>STEP 1 · 基本アバター</span>
        <span aria-hidden="true">→</span>
        <span aria-current={step === 2 ? 'step' : undefined}>STEP 2 · 着せ替え</span>
        <span aria-hidden="true">→</span>
        <span>STEP 3 · 保存</span>
      </nav>
      {/* 左側：3Dアバタープレビュー枠 */}
      <section className="avatar-preview-section">
        <div className="avatar-preview-header">
          <div className="avatar-preview-title">
            <span className="avatar-preview-badge">3Dプレビュー</span>
            <div className="avatar-camera-controls" role="group" aria-label="プレビュー視点">
              <button
                type="button"
                className={`avatar-cam-btn ${cameraFocus === 'full' ? 'active' : ''}`}
                aria-pressed={cameraFocus === 'full'}
                onClick={() => applyCameraFocus('full')}
              >
                全身
              </button>
              <button
                type="button"
                className={`avatar-cam-btn ${cameraFocus === 'head' ? 'active' : ''}`}
                aria-pressed={cameraFocus === 'head'}
                onClick={() => applyCameraFocus('head')}
              >
                顔アップ
              </button>
              <button type="button" className="avatar-cam-btn" onClick={resetPreviewView} title="角度を正面に戻す">
                正面
              </button>
            </div>
          </div>
          <div className="avatar-presets" hidden={step === 1}>
            <button type="button" className="avatar-preset-btn" onClick={() => applyPreset('casual')}>
              カジュアル
            </button>
            <button type="button" className="avatar-preset-btn" onClick={() => applyPreset('chic')}>
              シック
            </button>
            <button type="button" className="avatar-preset-btn" onClick={() => applyPreset('active')}>
              スポーティ
            </button>
          </div>
        </div>

        <div className={`avatar-preview-body${celebratingSave ? ' is-celebrating' : ''}`}>
          {celebratingSave && (
            <div className="avatar-save-celebrate-pill" role="status" aria-live="polite">
              <svg viewBox="0 0 20 20" width="15" height="15" fill="none" aria-hidden="true">
                <path d="M4.5 10.5l3.5 3.5 7.5-8" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>アバターを保存しました</span>
            </div>
          )}
          {hasPreviewBuild ? (
            <iframe
              key={previewAttempt}
              ref={iframeRef}
              onLoad={() => {
                frameEpoch.current++;
                const win=iframeRef.current?.contentWindow;
                if(win)iframeWindowRef.current=win;
                setPreviewError(false);
                setAck(null);
                win?.postMessage({type:'miraifu:catalog-request'},window.location.origin);
                if (hydrated) win?.postMessage({type:'miraifu:avatar',...current.current},window.location.origin);
                win?.postMessage({type:'miraifu:camera-focus',zone:cameraFocus},window.location.origin);
                const activeSky = document.documentElement.dataset.sky;
                if (activeSky) win?.postMessage({type:'miraifu:sky',sky:activeSky},window.location.origin);
              }}
              className="avatar-preview-iframe"
              title="3Dアバタープレビュー"
              src={assets.previewSrc}
            />
          ) : (
            <div className="avatar-preview-fallback">
              <svg className="avatar-fallback-icon" viewBox="0 0 64 64" width="52" height="52" aria-hidden="true">
                <circle cx="32" cy="20" r="11" fill="#dbeefa" stroke="#214e8a" strokeWidth="2.5" />
                <path d="M14 54 C14 40, 22 34, 32 34 C42 34, 50 40, 50 54" fill="#dbeefa" stroke="#214e8a" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
              <h3>3Dプレビュー</h3>
              <div className="avatar-preview-notice" role="status">
                {hasPreviewBuild === null ? '3Dプレビューを準備しています…' : '3Dプレビューを読み込めません。プレビューを確認できるまで確定できません。'}
              </div>
              {hasPreviewBuild === false && <button type="button" className="avatar-btn-secondary" onClick={retryPreviewBuildCheck}>再読み込み</button>}
            </div>
          )}
        </div>
        <p className="avatar-rotate-guide" aria-live="polite">
          {!confirmed && hydrated && hasPreviewBuild && !previewError && !sessionChanged
            ? '3Dプレビューに反映しています…'
            : 'ドラッグで360度回転できます'}
        </p>
      </section>

      {/* 右側：編集パネル */}
      <section className="avatar-editor-section" aria-labelledby="avatar-step-title">
        <div className="avatar-editor-title">
          <h2 id="avatar-step-title" tabIndex={-1}>{step === 1 ? 'あなたの分身を選ぼう！' : 'アバターの衣装とパーツ'}</h2>
          <p>{step === 1 ? '好きなタイプを選んで、着せ替えへ。' : 'パーツを選ぶと、3Dに反映されます。'}</p>
          {step === 2 && <button type="button" className="avatar-btn-secondary avatar-change-base" onClick={() => changeStep(1)}>基本アバターを変更</button>}
        </div>
        {settingsNotice && <p className="avatar-message" role="status">
          {settingsNotice}
          {previewError && <> <button type="button" className="avatar-btn-secondary" onClick={reloadPreview}>プレビューを再読み込み</button></>}
          {(sessionChanged || versionConflict) && <> <button type="button" className="avatar-btn-secondary" onClick={() => window.location.reload()}>画面を再読み込み</button></>}
        </p>}
        {saveError && <p className="avatar-message" role="status">このブラウザでは編集中の下書きを保存できません。</p>}
        {!hydrated ? (
          <div className="sk-parts-grid" role="status" aria-busy="true" style={{marginTop: 12}}>
            <span className="sr-only">保存したアバターを確認しています…</span>
            {[0, 1, 2, 3, 4, 5].map(idx => (
              <div key={idx} className="sk-part-tile" aria-hidden="true">
                <span className="sk-bone is-square" style={{width: '100%', flex: 1}} />
                <span className="sk-bone" style={{width: '70%', height: 14, marginTop: 8, alignSelf: 'center'}} />
              </div>
            ))}
          </div>
        ) : step === 1 ? <>
          {process.env.NODE_ENV === 'development' && effectiveGenderState.status === 'ready' && effectiveGenderState.source === 'development-fixture' && (
            <details className="avatar-dev-note">
              <summary>開発用の表示情報</summary>
              <p>開発用の仮データ：{effectiveGenderState.gender === 'female' ? '女性' : '男性'}の候補を表示中です。</p>
            </details>
          )}
          {!effectiveAllCandidates && effectiveGenderState.status !== 'ready' && (
            effectiveGenderState.status === 'loading'
              ? <div className="sk-row" role="status" aria-busy="true" style={{marginBottom: 10}}><span className="sr-only">アバター候補を確認しています…</span><span className="sk-bone is-pill" style={{width: 180, height: 18}} aria-hidden="true" /></div>
              : <p className="avatar-inline-hint" role="status">{effectiveGenderState.status === 'error' ? '候補を読み込めませんでした。標準アバターで続けられます。' : '候補は準備中です。標準アバターで続けられます。'}</p>
          )}
          {!effectiveAllCandidates && effectiveGenderState.status === 'ready' && catalogReceived && !candidates.some(base => models.some(model => model.id === base.id)) && <p className="avatar-inline-hint" role="status">候補は準備中です。標準アバターで続けられます。</p>}
          <div className="avatar-base-grid" aria-label="基本アバター" aria-busy={effectiveGenderState.status === 'loading' || (!catalogReceived && Boolean(hasPreviewBuild))}>
            {candidates.map(base => {
              const model = models.find(model => model.id === base.id);
              const selected = choice.baseAvatarId === base.id;
              const statusText = !model ? (catalogReceived ? '準備中' : '読込中…') : '';
              const cardLabel = base.ageLabel.includes('男') || base.ageLabel.includes('女')
                ? base.ageLabel
                : (base.id.includes('man') && !base.id.includes('woman')
                    ? `${base.ageLabel}男性`
                    : `${base.ageLabel}女性`);
              return <button key={base.id} type="button" className={`avatar-base-card ${selected ? 'selected' : ''}`} disabled={!model} aria-pressed={selected}
                aria-label={`${cardLabel}（${base.label}）${statusText ? `：${statusText}` : ''}`} onClick={() => {
                  if (!model || choice.baseAvatarId === base.id) return;
                  const restored = restoreAvatarChoice(model.defaults);
                  if (restored) {
                    if (assets.id === 'v3-unified-20261104') {
                      restored.choice.face = 2; // 初期表情をおだやか(2)にする
                    }
                    setChoice(restored.choice);
                    setNotice('');
                  }
                }}>
                <span className="avatar-thumbnail">
                  <Image
                    src={`${assets.baseImageRoot}/${base.id}.webp`}
                    alt={`${base.label}の全身像`}
                    width={384}
                    height={512}
                    unoptimized
                  />
                  {selected && <span className="avatar-thumbnail-selected" aria-hidden="true">✓ 選択中</span>}
                </span>
                <strong>{cardLabel}</strong>{statusText && <span className="avatar-card-status">{statusText}</span>}
              </button>;
            })}
          </div>
          {assets.id === 'legacy' && (
            <button type="button" className="avatar-legacy-choice" disabled={!standardModel} aria-pressed={choice.baseAvatarId === standardModelId} onClick={() => {
              updateChoice({ baseAvatarId: LEGACY_BASE_AVATAR_ID });
            }}>
              標準アバターを使う{choice.baseAvatarId === standardModelId && <span aria-hidden="true"> ✓</span>}
            </button>
          )}
          <div className="avatar-action-bar">
            <button type="button" className="avatar-go-btn" onClick={() => changeStep(2)}>このアバターで編集へ →</button>
          </div>
        </> : <>
          {/* カテゴリタブ */}
          <div className="avatar-tabs" aria-label="着せ替えのカテゴリ">
            <button
              type="button"
              className={`avatar-tab-btn ${activeTab === 'outerwear' ? 'active' : ''}`}
              aria-pressed={activeTab === 'outerwear'}
              onClick={() => selectTab('outerwear')}
            >
              上着・服
            </button>
            <button
              type="button"
              className={`avatar-tab-btn ${activeTab === 'pants' ? 'active' : ''}`}
              aria-pressed={activeTab === 'pants'}
              onClick={() => selectTab('pants')}
            >
              ズボン
            </button>
            <button
              type="button"
              className={`avatar-tab-btn ${activeTab === 'hair' ? 'active' : ''}`}
              aria-pressed={activeTab === 'hair'}
              onClick={() => selectTab('hair')}
            >
              髪型
            </button>
            <button
              type="button"
              className={`avatar-tab-btn ${activeTab === 'face' ? 'active' : ''}`}
              aria-pressed={activeTab === 'face'}
              onClick={() => selectTab('face')}
            >
              表情
            </button>
            <button
              type="button"
              className={`avatar-tab-btn ${activeTab === 'shoes' ? 'active' : ''}`}
              aria-pressed={activeTab === 'shoes'}
              onClick={() => selectTab('shoes')}
            >
              靴
            </button>
            <button type="button" className={`avatar-tab-btn ${activeTab === 'hat' ? 'active' : ''}`} aria-pressed={activeTab === 'hat'} onClick={() => selectTab('hat')}>帽子</button>
            <button
              type="button"
              className={`avatar-tab-btn ${activeTab === 'accessories' ? 'active' : ''}`}
              aria-pressed={activeTab === 'accessories'}
              onClick={() => selectTab('accessories')}
            >
              小物
            </button>
            <button type="button" className={`avatar-tab-btn ${activeTab === 'glasses' ? 'active' : ''}`} aria-pressed={activeTab === 'glasses'} onClick={() => selectTab('glasses')}>メガネ</button>
            <button
              type="button"
              className={`avatar-tab-btn ${activeTab === 'colors' ? 'active' : ''}`}
              aria-pressed={activeTab === 'colors'}
              onClick={() => selectTab('colors')}
            >
              色の調整
            </button>
            <button type="button" className={`avatar-tab-btn ${activeTab === 'costume' ? 'active' : ''}`} aria-pressed={activeTab === 'costume'} onClick={() => selectTab('costume')}>コスチューム</button>
          </div>

          <div className="avatar-category-content">
          {(choice.costume >= 0 || activeTab === 'costume') && <p className="avatar-inline-hint" role="status">{choice.costume >= 0 ? '着用中は一部のパーツが隠れます。「通常の服」で戻せます。' : '衣装を選んでも、元の着せ替えは残ります。'}</p>}
          {choice.costume < 0 && activeTab === 'hat' && <p className="avatar-inline-hint" role="status">{(choice.hat ?? -1) >= 0 ? '帽子をかぶると髪型は隠れます。「なし」で戻せます。' : '帽子を選ぶと3Dプレビューに反映されます。'}</p>}
          {activeTab === 'costume' && <div>
            <div className="avatar-options-grid">
              {COSTUME_OPTIONS.map(option => (
                <button type="button" key={option.value}
                  className={`avatar-option-card ${choice.costume === option.value ? 'selected' : ''}`}
                  aria-pressed={choice.costume === option.value}
                  disabled={option.value >= (partCounts.costume ?? 0)}
                  onClick={() => updateChoice({ costume: option.value })}>
                  <AvatarPartThumbnail headImageRoot={assets.headImageRoot} slot="costume" value={option.value} baseAvatarId={choice.baseAvatarId} />
                  <div className="avatar-option-label">{option.label}</div>
                </button>
              ))}
            </div>
          </div>}
          {/* タブに応じたコンテンツ */}
          {activeTab === 'outerwear' && (
            <div>
              <div className="avatar-options-grid">
                {AVATAR_OPTIONS.outerwear.map((opt) => (
                  <button
                    type="button"
                    key={opt.value}
                    className={`avatar-option-card ${choice.outerwear === opt.value ? 'selected' : ''}`}
                    aria-pressed={choice.outerwear === opt.value}
                    disabled={opt.value >= (partCounts.outerwear ?? 0)}
                    title={opt.value >= (partCounts.outerwear ?? 0) ? 'プレビューの更新後に利用できます' : undefined}
                    onClick={() => updateChoice({ outerwear: opt.value })}
                  >
                    <AvatarPartThumbnail headImageRoot={assets.headImageRoot} slot="outerwear" value={opt.value} baseAvatarId={choice.baseAvatarId} />
                    <div className="avatar-option-label">{opt.label}</div>
                  </button>
                ))}
              </div>

              <div className="avatar-color-group">
                <div className="avatar-color-title">上着の色</div>
                <div className="avatar-palette-grid">
                  {COLOR_PALETTE.tops.map((c) => (
                    <button
                      type="button"
                      key={c.hex}
                      className={`avatar-color-dot ${choice.topColor.toLowerCase() === c.hex.toLowerCase() ? 'selected' : ''}`}
                      style={{ background: c.hex }}
                      title={c.label}
                      aria-label={c.label}
                      aria-pressed={choice.topColor.toLowerCase() === c.hex.toLowerCase()}
                      onClick={() => updateChoice({ topColor: c.hex })}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'pants' && (
            <div>
              <div className="avatar-options-grid">
                {AVATAR_OPTIONS.pants.map((opt) => (
                  <button
                    type="button"
                    key={opt.value}
                    className={`avatar-option-card ${choice.pants === opt.value ? 'selected' : ''}`}
                    aria-pressed={choice.pants === opt.value}
                    disabled={opt.value >= (partCounts.pants ?? 0)}
                    title={opt.value >= (partCounts.pants ?? 0) ? 'プレビューの更新後に利用できます' : undefined}
                    onClick={() => updateChoice({ pants: opt.value })}
                  >
                    <AvatarPartThumbnail headImageRoot={assets.headImageRoot} slot="pants" value={opt.value} baseAvatarId={choice.baseAvatarId} />
                    <div className="avatar-option-label">{opt.label}</div>
                  </button>
                ))}
              </div>

              <div className="avatar-color-group">
                <div className="avatar-color-title">ズボンの色</div>
                <div className="avatar-palette-grid">
                  {COLOR_PALETTE.pants.map((c) => (
                    <button
                      type="button"
                      key={c.hex}
                      className={`avatar-color-dot ${choice.pantsColor.toLowerCase() === c.hex.toLowerCase() ? 'selected' : ''}`}
                      style={{ background: c.hex }}
                      title={c.label}
                      aria-label={c.label}
                      aria-pressed={choice.pantsColor.toLowerCase() === c.hex.toLowerCase()}
                      onClick={() => updateChoice({ pantsColor: c.hex })}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'hair' && (
            <div>
              <div className="avatar-options-grid">
                {AVATAR_OPTIONS.hair.map((opt) => (
                  <button
                    type="button"
                    key={opt.value}
                    className={`avatar-option-card ${choice.hair === opt.value ? 'selected' : ''}`}
                    aria-pressed={choice.hair === opt.value}
                    disabled={opt.value >= (partCounts.hair ?? 0)}
                    title={opt.value >= (partCounts.hair ?? 0) ? 'プレビューの更新後に利用できます' : undefined}
                    onClick={() => updateChoice({ hair: opt.value })}
                  >
                    <AvatarPartThumbnail headImageRoot={assets.headImageRoot} slot="hair" value={opt.value} baseAvatarId={choice.baseAvatarId} />
                    <div className="avatar-option-label">{hairLabel(opt.value, opt.label, choice.baseAvatarId)}</div>
                  </button>
                ))}
              </div>

              <div className="avatar-color-group">
                <div className="avatar-color-title">髪色</div>
                <div className="avatar-palette-grid">
                  {COLOR_PALETTE.hair.map((c) => (
                    <button
                      type="button"
                      key={c.hex}
                      className={`avatar-color-dot ${choice.hairColor.toLowerCase() === c.hex.toLowerCase() ? 'selected' : ''}`}
                      style={{ background: c.hex }}
                      title={c.label}
                      aria-label={c.label}
                      aria-pressed={choice.hairColor.toLowerCase() === c.hex.toLowerCase()}
                      onClick={() => updateChoice({ hairColor: c.hex })}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'face' && (
            <div className="avatar-options-grid">
              {AVATAR_OPTIONS.face.map((opt) => (
                <button
                  type="button"
                  key={opt.value}
                  className={`avatar-option-card ${choice.face === opt.value ? 'selected' : ''}`}
                  aria-pressed={choice.face === opt.value}
                  disabled={opt.value >= (partCounts.face ?? 0)}
                  title={opt.value >= (partCounts.face ?? 0) ? 'プレビューの更新後に利用できます' : undefined}
                  onClick={() => updateChoice({ face: opt.value })}
                >
                  <AvatarPartThumbnail headImageRoot={assets.headImageRoot} slot="face" value={opt.value} baseAvatarId={choice.baseAvatarId} />
                  <div className="avatar-option-label">
                    {opt.value === 0 ? 'きりっと' : opt.value === 1 ? '笑顔' : opt.value === 2 ? 'おだやか' : opt.label}
                  </div>
                </button>
              ))}
            </div>
          )}

          {activeTab === 'shoes' && (
            <div className="avatar-options-grid">
              {AVATAR_OPTIONS.shoes.map((opt) => (
                <button
                  type="button"
                  key={opt.value}
                  className={`avatar-option-card ${choice.shoes === opt.value ? 'selected' : ''}`}
                  aria-pressed={choice.shoes === opt.value}
                  disabled={opt.value >= (partCounts.shoes ?? 0)}
                  title={opt.value >= (partCounts.shoes ?? 0) ? 'プレビューの更新後に利用できます' : undefined}
                  onClick={() => updateChoice({ shoes: opt.value })}
                >
                  <AvatarPartThumbnail headImageRoot={assets.headImageRoot} slot="shoes" value={opt.value} baseAvatarId={choice.baseAvatarId} />
                  <div className="avatar-option-label">{opt.label}</div>
                </button>
              ))}
            </div>
          )}

          {activeTab === 'hat' && (
            <div>
              <div className="avatar-color-title">帽子</div>
              <div className="avatar-options-grid">
                {AVATAR_OPTIONS.hat.slice(hatPage * 3, hatPage * 3 + 3).map(opt => (
                  <button
                    type="button"
                    key={opt.value}
                    className={`avatar-option-card ${(choice.hat ?? -1) === opt.value ? 'selected' : ''}`}
                    aria-pressed={(choice.hat ?? -1) === opt.value}
                    disabled={opt.value >= (partCounts.hat ?? 0)}
                    onClick={() => updateChoice({ hat: opt.value })}
                  >
                    <AvatarPartThumbnail headImageRoot={assets.headImageRoot} slot="hat" value={opt.value} baseAvatarId={choice.baseAvatarId} />
                    <div className="avatar-option-label">{opt.label}</div>
                  </button>
                ))}
              </div>
              <nav className="avatar-option-pages" aria-label="帽子のページ">
                <button type="button" aria-label="前の帽子" disabled={hatPage === 0} onClick={() => setHatPage(page => page - 1)}>← 前へ</button>
                <span aria-live="polite">{hatPage + 1} / {Math.ceil(AVATAR_OPTIONS.hat.length / 3)}</span>
                <button type="button" aria-label="次の帽子" disabled={(hatPage + 1) * 3 >= AVATAR_OPTIONS.hat.length} onClick={() => setHatPage(page => page + 1)}>次へ →</button>
              </nav>
            </div>
          )}
          {activeTab === 'glasses' && (
            <div>
              <div className="avatar-color-title">メガネ</div>
              <div className="avatar-options-grid">
                {AVATAR_OPTIONS.glasses.map(opt => (
                  <button type="button" key={opt.value} className={`avatar-option-card ${choice.glasses === opt.value ? 'selected' : ''}`} aria-pressed={choice.glasses === opt.value} disabled={opt.value >= (partCounts.glasses ?? 0)} onClick={() => updateChoice({glasses:opt.value})}>
                    <AvatarPartThumbnail headImageRoot={assets.headImageRoot} slot="glasses" value={opt.value} baseAvatarId={choice.baseAvatarId}/>
                    <div className="avatar-option-label">{opt.label}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
          {activeTab === 'accessories' && (
            <div>
              <div className="avatar-color-title">小物</div>
              <div className="avatar-options-grid">
                {AVATAR_OPTIONS.accessory.slice(accessoryPage*3,accessoryPage*3+3).map(opt => (
                  <button type="button" key={opt.value} className={`avatar-option-card ${choice.accessory === opt.value ? 'selected' : ''}`} aria-pressed={choice.accessory === opt.value} disabled={opt.value >= (partCounts.accessory ?? 0)} onClick={() => updateChoice({accessory:opt.value})}>
                    <AvatarPartThumbnail headImageRoot={assets.headImageRoot} slot="accessory" value={opt.value} baseAvatarId={choice.baseAvatarId}/>
                    <div className="avatar-option-label">{opt.label}</div>
                  </button>
                ))}
              </div>
              <nav className="avatar-option-pages" aria-label="小物のページ">
                <button type="button" aria-label="前の小物" disabled={accessoryPage===0} onClick={()=>setAccessoryPage(page=>page-1)}>← 前へ</button>
                <span aria-live="polite">{accessoryPage+1} / {Math.ceil(AVATAR_OPTIONS.accessory.length/3)}</span>
                <button type="button" aria-label="次の小物" disabled={(accessoryPage+1)*3>=AVATAR_OPTIONS.accessory.length} onClick={()=>setAccessoryPage(page=>page+1)}>次へ →</button>
              </nav>
            </div>
          )}

          {activeTab === 'colors' && (
            <div className="avatar-color-settings">
              <div className="avatar-color-group">
                <div className="avatar-color-title">肌色：{SKIN_COLORS.find(color => color.value.toLowerCase() === choice.skinColor.toLowerCase())?.label.replace('肌色・', '') ?? 'カスタム'}</div>
                {catalogReceived && !skinColorSupported && (
                  <p role="status">このプレビューでは肌色を変更できません。</p>
                )}
                <div className="avatar-palette-grid">
                  {SKIN_COLORS.map(color => (
                    <button type="button" key={color.value}
                      className={`avatar-color-dot ${choice.skinColor.toLowerCase() === color.value.toLowerCase() ? 'selected' : ''}`}
                      style={{ background: color.swatch }} title={color.label} aria-label={color.label}
                      aria-pressed={choice.skinColor.toLowerCase() === color.value.toLowerCase()}
                      disabled={!skinColorSupported}
                      onClick={() => updateChoice({ skinColor: color.value })} />
                  ))}
                </div>
              </div>
              <div className="avatar-color-group">
                <div className="avatar-color-title">上着の色</div>
                <div className="avatar-palette-grid">
                  {COLOR_PALETTE.tops.map((c) => (
                    <button
                      type="button"
                      key={c.hex}
                      className={`avatar-color-dot ${choice.topColor.toLowerCase() === c.hex.toLowerCase() ? 'selected' : ''}`}
                      style={{ background: c.hex }}
                      title={c.label}
                      aria-label={c.label}
                      aria-pressed={choice.topColor.toLowerCase() === c.hex.toLowerCase()}
                      onClick={() => updateChoice({ topColor: c.hex })}
                    />
                  ))}
                </div>
              </div>

              <div className="avatar-color-group">
                <div className="avatar-color-title">ズボンの色</div>
                <div className="avatar-palette-grid">
                  {COLOR_PALETTE.pants.map((c) => (
                    <button
                      type="button"
                      key={c.hex}
                      className={`avatar-color-dot ${choice.pantsColor.toLowerCase() === c.hex.toLowerCase() ? 'selected' : ''}`}
                      style={{ background: c.hex }}
                      title={c.label}
                      aria-label={c.label}
                      aria-pressed={choice.pantsColor.toLowerCase() === c.hex.toLowerCase()}
                      onClick={() => updateChoice({ pantsColor: c.hex })}
                    />
                  ))}
                </div>
              </div>

              <div className="avatar-color-group">
                <div className="avatar-color-title">髪色</div>
                <div className="avatar-palette-grid">
                  {COLOR_PALETTE.hair.map((c) => (
                    <button
                      type="button"
                      key={c.hex}
                      className={`avatar-color-dot ${choice.hairColor.toLowerCase() === c.hex.toLowerCase() ? 'selected' : ''}`}
                      style={{ background: c.hex }}
                      title={c.label}
                      aria-label={c.label}
                      aria-pressed={choice.hairColor.toLowerCase() === c.hex.toLowerCase()}
                      onClick={() => updateChoice({ hairColor: c.hex })}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          </div>
          {/* アクションバー */}
          <div className="avatar-action-bar">
            <button
              type="button"
              className={`avatar-go-btn${celebratingSave ? ' is-saved' : ''}`}
              disabled={!hydrated || !confirmed || saving || unsupportedModel || unsupportedParts}
              title={!confirmed && hydrated ? '3Dプレビューの反映を待っています…' : undefined}
              onClick={handleSave}
            >
              <span>{celebratingSave ? '保存しました' : saving ? '保存しています…' : saveLabel}</span>
              <span aria-hidden="true">{celebratingSave ? '✓' : '→'}</span>
            </button>
          </div>
        </>}
      </section>
    </main>
    </>
  );
}
