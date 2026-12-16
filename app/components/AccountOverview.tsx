import Link from 'next/link';
import {Logo} from './Logo';
import {LogoutButton} from './LogoutButton';
import {AccountAvatarPreview} from './AccountAvatarPreview';
import {CelebrationBurst} from './cinematic/CelebrationBurst';
import {TutorialTriggerButton} from './tutorial/TutorialTriggerButton';
import {accountAvatarForProfile} from '../../server/account/avatar-store';
import {ageBadge} from '../../shared/profile-demographics';
import {accountDestinationHref} from '../../shared/account-navigation';
import {materialHref} from '../../shared/materials';
import '../account/account.css';

export type AccountOverviewUser = {
 id:string; email:string|null;
 profile:{nickname:string;gender:string|null;age:number|null;wantsToLearn:string[];teaches:string[];avatarAppearance:unknown;avatarVersion:number}|null;
 preferences:{interests:string[];strengths:string|null;goal:string|null}|null;
};

export type AccountActivity = {
 timeOfDay: 'morning' | 'afternoon' | 'evening';
 viewedMaterials: number | null;
 completedMaterials: number | null;
 friendCount: number | null;
 plazaOnline: number | null;
};

const timeGreetingNote: Record<AccountActivity['timeOfDay'], string> = {
 morning: '朝のひと息に、新しい学びを。',
 afternoon: '午後の空き時間に、ちょっと寄り道。',
 evening: '今日もおつかれさま。ゆっくり学ぼう。',
};

function Topics({items,tone}:{items:string[];tone:string}) {
 return items.length ? <span className={`account-topics account-topics-${tone}`}>{items.map((item,index)=><span key={`${item}-${index}`}>{item}</span>)}</span> : <span className="account-unset">未設定</span>;
}

export function AccountOverview({user,updated=false,avatarUpdated=false,incoming=null,resume=null,activity=null}:{
 user:AccountOverviewUser;updated?:boolean;avatarUpdated?:boolean;incoming?:number|null;
 resume?:{materialId:string;title:string;sectionId:string;sectionTitle:string}|null;
 activity?:AccountActivity|null;
}) {
 const nickname = user.profile?.nickname || '利用者';
 const badge = ageBadge(user.profile?.age);
 const accountAvatar = accountAvatarForProfile(user.id,user.profile);
 const completed = activity?.completedMaterials ?? 0;
 const viewed = activity?.viewedMaterials ?? 0;
 const friends = activity?.friendCount ?? null;
 const plazaOnline = activity?.plazaOnline ?? null;
 const hasAvatar = Boolean(accountAvatar.appearance);
 return <main className="account-page">
  {(updated || avatarUpdated) && <CelebrationBurst trigger={updated ? 1 : 2} />}
  <header className="account-header"><Logo priority/><span className="account-header-caption">世代をこえて、学び合う未来へ。</span><TutorialTriggerButton label="体験ガイド" className="tutorial-account-header-btn"/><Link className="account-home-link" href="/" aria-label="トップページへ">← トップページへ</Link></header>
  <div className="account-page-body">
   <div className="account-page-heading">
    <div>
     <div className="account-heading-meta">
      <p className="account-eyebrow">マイページ</p>
      {activity && <span className="account-time-note">{timeGreetingNote[activity.timeOfDay]}</span>}
      {plazaOnline !== null && <span className={`account-plaza-pulse ${plazaOnline > 0 ? 'is-live' : ''}`}>
       <span className="account-pulse-dot" aria-hidden="true"/>
       {plazaOnline > 0 ? `いま広場に ${plazaOnline}人` : 'いま広場は静か（一番乗りできます）'}
      </span>}
     </div>
     <h1>こんにちは、{nickname}さん。</h1>
     <p>あなたの「好き」の続きを、ここから。</p>
    </div>
    <nav className="account-page-actions" aria-label="ミライフの機能">
     <Link className="secondary-button" href="/ai-navi">未来ナビを開く</Link>
     <Link className="secondary-button" href="/materials">教材を探す</Link>
     <Link className="secondary-button" href={accountDestinationHref(incoming ? 'friend-requests' : 'friends')}>フレンド{incoming ? `（申請 ${incoming}件）` : ''}</Link>
     <Link className="primary-button account-world-link" href="/plaza">広場に入る <span aria-hidden="true">↗</span></Link>
    </nav>
   </div>
   {activity && <section className="account-stamp-bar" aria-label="あなたの学びの足あと">
    <span className="account-stamp-label">足あとスタンプ</span>
    <Link className={`account-stamp ${completed > 0 ? 'is-done' : viewed > 0 ? 'is-active' : ''}`} href="/materials">
     <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M3.5 4.5A2 2 0 0 1 5.5 2.5H16v14H5.5a2 2 0 0 0-2 2V4.5Zm0 12a2 2 0 0 1 2-2H16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
     <span>{completed > 0 ? `教材 完了 ${completed}件` : viewed > 0 ? `教材 閲覧 ${viewed}件` : '教材 まだ0件'}</span>
    </Link>
    <Link className={`account-stamp ${friends && friends > 0 ? 'is-pink' : ''}`} href={accountDestinationHref(incoming ? 'friend-requests' : 'friends')}>
     <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><circle cx="7.5" cy="7" r="2.7" fill="none" stroke="currentColor" strokeWidth="1.7"/><path d="M3 16c.6-2.5 2.4-3.8 4.5-3.8S11.4 13.5 12 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/><circle cx="14" cy="8.2" r="2" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="M13.3 12.6c1.6.2 3 1.3 3.7 3.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
     <span>フレンド {friends ?? 0}人</span>
    </Link>
    <Link className={`account-stamp ${hasAvatar ? 'is-gold' : ''}`} href="/avatar">
     <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M10 2.5 12 7.2l5 .5-3.8 3.3 1.2 4.9L10 13.3 5.6 15.9l1.2-4.9L3 7.7l5-.5L10 2.5Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/></svg>
     <span>マイアバター {hasAvatar ? '設定済み ✓' : '未設定'}</span>
    </Link>
    <Link className="account-stamp account-stamp-navi" href="/ai-navi">
     <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="m12.8 7.2-1.7 4.2-4.2 1.7 1.7-4.2 4.2-1.7Z" fill="currentColor"/></svg>
     <span>次のテーマをAIに聞く →</span>
    </Link>
   </section>}
   {resume&&<section className="account-info-card account-resume" aria-label="学習を再開">
    <h2><Link href={materialHref({id:resume.materialId,section:resume.sectionId})}>学習を再開</Link></h2>
    <p>{resume.title} · {resume.sectionTitle}</p>
   </section>}
   {updated&&<p role="status" className="account-notice">✓ プロフィールを保存しました。</p>}
   {avatarUpdated&&<p role="status" className="account-notice">✓ アバターを保存しました。</p>}
   {(!user.profile?.gender||!badge)&&<p role="status" className="account-notice account-notice-warning">性別・年齢の登録が必要です。<Link href="/account/edit">プロフィールを編集してください →</Link></p>}
   <div className="account-grid">
    <aside className="account-avatar-card" aria-label="あなたのアバター">
     <div className="account-avatar-heading"><span className="account-eyebrow">MY AVATAR</span><span className="account-avatar-dot" aria-hidden="true"/></div>
     <AccountAvatarPreview key={`${user.id}-${accountAvatar.version}`} ownerId={user.id} nickname={nickname} gender={user.profile?.gender || null} accountAvatar={accountAvatar}/>
     <div className="account-avatar-identity"><span className="account-age-badge">{badge || '年齢バッジ未設定'}</span><h2>{nickname}</h2><p>いまのあなたのアバター</p></div>
     <Link className="secondary-button account-avatar-edit" href="/avatar">アバターを変更 <span aria-hidden="true">↗</span></Link>
     <p className="account-avatar-note">{accountAvatar.appearance ? '外見はアカウントに保存されています。' : '編集画面で保存すると、別の端末でも同じ外見を使えます。'}</p>
    </aside>
    <section className="account-profile" aria-label="あなたのプロフィール">
     <div className="account-profile-heading"><div><p className="account-eyebrow">MY PROFILE</p><h2>あなたのプロフィール</h2></div><div className="account-profile-actions"><Link className="secondary-button account-profile-edit" href="/account/edit">プロフィールを編集 <span aria-hidden="true">↗</span></Link><LogoutButton/></div></div>
     <section className="account-info-card"><div className="account-card-heading"><span className="account-card-number">01</span><h3>基本情報</h3></div><dl className="account-details account-basic-details">
      <div className="account-email-row"><dt>メールアドレス</dt><dd>{user.email || '未設定'}</dd></div>
      <div><dt>性別</dt><dd>{user.profile?.gender==='male'?'男性':user.profile?.gender==='female'?'女性':'未設定'}</dd></div>
      <div><dt>年齢バッジ</dt><dd>{badge || '未設定'}</dd></div>
     </dl></section>
     <section className="account-info-card"><div className="account-card-heading"><span className="account-card-number">02</span><h3>好きなこと・学びのこと</h3></div><dl className="account-details account-learning-details">
      <div><dt>興味のある分野</dt><dd><Topics items={user.preferences?.interests || []} tone="blue"/></dd></div>
      <div><dt>学びたいこと</dt><dd><Topics items={user.profile?.wantsToLearn || []} tone="green"/></dd></div>
      <div><dt>教えられること</dt><dd><Topics items={user.profile?.teaches || []} tone="pink"/></dd></div>
     </dl></section>
     <section className="account-info-card account-private-card"><div className="account-card-heading"><span className="account-card-number">03</span><h3>自分のこと、これからのこと</h3><span className="account-private-label">本人のみ</span></div><dl className="account-details account-private-details">
      <div><dt>得意なこと（本人のみ）</dt><dd>{user.preferences?.strengths || <span className="account-unset">未設定</span>}</dd></div>
      <div><dt>目標（本人のみ）</dt><dd>{user.preferences?.goal || <span className="account-unset">未設定</span>}</dd></div>
     </dl><p className="account-private-note">この内容は、ほかの利用者には表示されません。</p></section>
    </section>
   </div>
   <footer className="account-footer"><span>ME LIFE</span> 小さな一歩が、未来を変える。</footer>
  </div>
 </main>;
}
