"use client";
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {profileEditInput,type AccountProfile,type ProfileFields} from '../../shared/account-profile';
import {notifyAuthChanged} from '../../shared/auth/events';
import {ageBadge} from '../../shared/profile-demographics';

type Draft=ProfileFields;
type Editor={draft:Draft;profileVersion:number;preferencesVersion:number;ownerId:string;profileComplete:boolean};
const tagFields=[['interests','興味のある分野'],['wantsToLearn','学びたいこと'],['teaches','教えられること']] as const;
type InitialProfile = AccountProfile & {ownerId: string};

function buildEditor(body: InitialProfile): Editor {
 const data=profileEditInput(Object.fromEntries(Object.entries(body).filter(([key])=>key!=='ownerId')),true);
 if(typeof body.ownerId!=='string'||!body.ownerId)throw new Error('プロフィールを確認できませんでした。');
 return {ownerId:body.ownerId,profileVersion:data.profileVersion,preferencesVersion:data.preferencesVersion,profileComplete:Boolean(data.gender && ageBadge(data.age)),draft:{gender:data.gender,age:data.age,nickname:data.nickname,interests:data.interests.length?data.interests:[''],wantsToLearn:data.wantsToLearn.length?data.wantsToLearn:[''],teaches:data.teaches.length?data.teaches:[''],strengths:data.strengths,goal:data.goal}};
}

export function ProfileEditForm({initialProfile,loginHref,savedHref,cancelHref,editingInterests,cancelRequiresProfile}:{
 initialProfile?:InitialProfile;loginHref:string;savedHref:string;cancelHref:string;editingInterests:boolean;cancelRequiresProfile:boolean;
}){
 const router=useRouter();
 const [editor,setEditor]=useState<Editor|null>(()=>{
  if(!initialProfile)return null;
  try{return buildEditor(initialProfile);}catch{return null;}
 });
 const initialEditorReady=useRef(editor!==null);
 const [loading,setLoading]=useState(!editor);
 const [attempt,setAttempt]=useState(0);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [conflict,setConflict]=useState(false);
 const [needsLogin,setNeedsLogin]=useState(false);
 const pending=useRef(false);
 useEffect(()=>{
  if(initialEditorReady.current&&attempt===0)return;
  const controller=new AbortController();
  async function load(){
   try{
    const response=await fetch('/api/account/profile',{cache:'no-store',signal:controller.signal});
    if(controller.signal.aborted)return;
    if(response.status===401){router.replace(loginHref);return;}
    if(!response.ok)throw new Error('プロフィールを読み込めませんでした。');
    const body=await response.json() as InitialProfile;
    const next=buildEditor(body);
    if(controller.signal.aborted)return;
    setEditor(next);
    setError('');
   }catch{if(!controller.signal.aborted)setError('プロフィールを読み込めませんでした。もう一度お試しください。');}
   finally{if(!controller.signal.aborted)setLoading(false);}
  }
  void load();return()=>controller.abort();
 },[attempt,initialProfile,loginHref,router]);
 function change<K extends keyof Draft>(key:K,value:Draft[K]){setEditor(current=>current?{...current,draft:{...current.draft,[key]:value}}:null);}
 async function save(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(!editor||pending.current)return;
  setError('');setConflict(false);setNeedsLogin(false);
  const tags=(value:string[])=>value.map(x=>x.trim()).filter(Boolean);
  let input:AccountProfile;
  try{input=profileEditInput({...editor.draft,interests:tags(editor.draft.interests),wantsToLearn:tags(editor.draft.wantsToLearn),teaches:tags(editor.draft.teaches),profileVersion:editor.profileVersion,preferencesVersion:editor.preferencesVersion});}
  catch(error){setError(error instanceof Error?error.message:'入力内容を確認してください。');return;}
  pending.current=true;setBusy(true);
  try{
   const response=await fetch('/api/account/profile',{method:'PATCH',headers:{'Content-Type':'application/json','X-Profile-Owner':editor.ownerId},body:JSON.stringify(input)});
   if(!response.ok){
    const data=await response.json();
    setConflict(response.status===409);setNeedsLogin(response.status===401);
    setError(data.message||'保存できませんでした。入力内容は残しています。');return;
   }
   notifyAuthChanged();router.replace(savedHref);router.refresh();
  }catch{setError('通信できませんでした。入力内容は残しています。もう一度お試しください。');}
  finally{pending.current=false;setBusy(false);}
 }
 return <section className="profile-edit-screen">
  <div className="profile-edit-head">
   <div>
    <p className="profile-edit-eyebrow">PROFILE EDIT</p>
    <h1>プロフィールを編集</h1>
    <p className="profile-edit-desc">表示名・学びたいこと・教えられることはワールドにも反映されます。</p>
   </div>
   <Link className="profile-edit-avatar-link" href="/avatar">アバター衣装を変更 <span aria-hidden="true">↗</span></Link>
  </div>
  {editingInterests&&<p className="profile-edit-callout profile-edit-callout-info">未来ナビで使いたいテーマを「興味のある分野」に入力してください。</p>}
  {editor&&!editor.profileComplete&&<p className="profile-edit-callout">先へ進むには性別と年齢を登録してください。</p>}
  {loading&&<p role="status">プロフィールを読み込んでいます…</p>}
  {error&&<p role="alert" className="form-alert">{error}</p>}
  {!loading&&!editor&&<button type="button" className="profile-edit-cancel" onClick={()=>{setLoading(true);setAttempt(x=>x+1);}}>読み込みをやり直す</button>}
  {editor&&<form className="profile-edit-form" onSubmit={save} aria-busy={busy}>
   <fieldset disabled={busy} className="profile-edit-fields">
    <legend className="sr-only">編集するプロフィール</legend>

    <section className="profile-edit-card" aria-labelledby="profile-card-basic">
     <div className="profile-edit-card-head">
      <span className="profile-edit-num" aria-hidden="true">01</span>
      <h2 id="profile-card-basic">基本情報</h2>
     </div>
     <div className="profile-edit-basic-grid">
      <div className="form-field profile-edit-span-full">
       <label htmlFor="profile-nickname">ニックネーム（必須）</label>
       <input id="profile-nickname" autoComplete="nickname" required maxLength={20} value={editor.draft.nickname} onChange={event=>change('nickname',event.target.value)} aria-describedby="profile-nickname-hint"/>
       <span className="profile-edit-hint" id="profile-nickname-hint">20文字以内。広場やフレンド画面で表示されます。</span>
      </div>
      <div className="form-field">
       <label htmlFor="profile-gender">性別（必須）</label>
       <select id="profile-gender" required value={editor.draft.gender??''} onChange={event=>change('gender',event.target.value==='male'?'male':event.target.value==='female'?'female':null)}>
        <option value="">選択してください</option>
        <option value="male">男性</option>
        <option value="female">女性</option>
       </select>
      </div>
      <div className="form-field">
       <label htmlFor="profile-age">年齢（必須・本人のみ）</label>
       <input id="profile-age" type="number" required min={18} max={130} step={1} value={editor.draft.age??''} onChange={event=>change('age',event.target.value===''?null:Number(event.target.value))} aria-describedby="profile-age-hint"/>
       <span className="profile-edit-hint" id="profile-age-hint">18歳以上が対象です。実年齢は公開されず、年齢バッジのみ表示されます。</span>
       <span className="profile-age-preview" role="status">年齢バッジ：{ageBadge(editor.draft.age)??'未設定'}</span>
      </div>
     </div>
    </section>

    <section className="profile-edit-card" aria-labelledby="profile-card-topics">
     <div className="profile-edit-card-head">
      <span className="profile-edit-num profile-edit-num-pink" aria-hidden="true">02</span>
      <h2 id="profile-card-topics">興味・学び・教えられること</h2>
     </div>
     <div className="profile-topics-stack">
      {tagFields.map(([key,label])=><fieldset className={`profile-topic-group profile-topic-group-${key}`} key={key}>
       <legend>{label}</legend>
       <div className="profile-topic-rows">
        {editor.draft[key].map((value,index)=><div className="profile-topic-row form-field" key={index}>
         <label className="sr-only" htmlFor={`profile-${key}-${index}`}>{index===0?label:`${label} ${index+1}`}</label>
         <textarea rows={1} id={`profile-${key}-${index}`} maxLength={30} value={value} onChange={event=>change(key,editor.draft[key].map((item,i)=>i===index?event.target.value:item))} aria-describedby={`profile-${key}-hint`} placeholder="例：写真、園芸、英会話"/>
         <button type="button" className="profile-topic-remove" aria-label={`${label} ${index+1}を削除`} onClick={()=>change(key,editor.draft[key].length===1?['']:editor.draft[key].filter((_,i)=>i!==index))}>削除</button>
        </div>)}
       </div>
       <p className="profile-edit-hint" id={`profile-${key}-hint`}>1項目ずつ入力してください（30文字・10項目以内）。空欄は保存されません。</p>
       <button type="button" className="profile-topic-add" disabled={editor.draft[key].length>=10} onClick={()=>change(key,[...editor.draft[key],''])}>{label}を追加</button>
      </fieldset>)}
     </div>
    </section>

    <section className="profile-edit-card" aria-labelledby="profile-card-private">
     <div className="profile-edit-card-head">
      <span className="profile-edit-num profile-edit-num-green" aria-hidden="true">03</span>
      <h2 id="profile-card-private">自分のこと・これからのこと</h2>
      <span className="profile-edit-private-tag">本人のみ表示</span>
     </div>
     <div className="profile-edit-private-grid">
      <div className="form-field">
       <label htmlFor="profile-strengths">得意なこと（本人のみ）</label>
       <textarea id="profile-strengths" rows={4} maxLength={500} value={editor.draft.strengths} onChange={event=>change('strengths',event.target.value)} aria-describedby="profile-private-hint"/>
      </div>
      <div className="form-field">
       <label htmlFor="profile-goal">目標（本人のみ）</label>
       <textarea id="profile-goal" rows={4} maxLength={500} value={editor.draft.goal} onChange={event=>change('goal',event.target.value)} aria-describedby="profile-private-hint"/>
      </div>
     </div>
     <span className="profile-edit-hint" id="profile-private-hint">それぞれ500文字以内。マイページだけに表示され、ほかの利用者には見えません。</span>
    </section>
   </fieldset>

   {conflict&&<p className="profile-edit-recovery"><button type="button" className="profile-topic-add" onClick={()=>window.location.reload()}>入力内容を破棄して最新情報を読み込む</button></p>}
   {needsLogin&&<p className="profile-edit-recovery"><Link href={loginHref} target="_blank" rel="noopener noreferrer">別タブでログインする</Link>と、入力内容を残して再試行できます。</p>}
   <div className="profile-edit-bar">
    <Link className="profile-edit-cancel" href={cancelRequiresProfile && !editor.profileComplete ? '/account' : cancelHref}>キャンセル</Link>
    <button type="submit" className="profile-edit-save" disabled={busy||conflict}>{busy?'保存中…':'変更を保存'}</button>
   </div>
  </form>}
 </section>;
}
