import { existsSync } from 'node:fs';
import { join } from 'node:path';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ageBadge } from '../../shared/profile-demographics';
import { getCurrentUser } from '../../server/auth/server';
import { accountAvatarForProfile } from '../../server/account/avatar-store';
import { getRegisteredAvatarGender, type AvatarGenderState } from '../../shared/avatar-candidates';
import { V3_UNIFIED_ASSETS } from '../../shared/avatar-development-assets';
import { Logo } from '../components/Logo';
import { AvatarCustomizer } from './AvatarCustomizer';
import './avatar.css';

export async function AvatarEditorPage({ searchParams, verification = false }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  verification?: boolean;
}) {
  const user = await getCurrentUser();
  const profile = user?.profile;
  if (user && (!profile || (profile.gender !== 'male' && profile.gender !== 'female') || !ageBadge(profile.age))) {
    redirect('/account/edit');
  }

  const query = await searchParams;
  const fixture = query.avatarGenderFixture;
  const selectedGender = fixture === 'male' || fixture === 'female' ? fixture : undefined;
  const registered = getRegisteredAvatarGender();
  const genderState: AvatarGenderState = selectedGender
    ? { status: 'ready', gender: selectedGender, source: verification ? 'development-fixture' : 'selection' }
    : registered.status === 'ready' ? registered
      : profile?.gender === 'male' || profile?.gender === 'female'
        ? { status: 'ready', gender: profile.gender, source: 'profile' }
        : { status: 'unconnected' };
  const route = verification ? '/avatar/v3' : '/avatar';
  const ownerId = user?.id ?? 'avatar-v3-preview';
  const currentModeLabel = selectedGender === 'male' ? '男性用（若者・大人・シニア）'
    : selectedGender === 'female' ? '女性用（若者・大人・シニア）' : '男女6体';

  // Only the ordinary development route uses an optional local preview build.
  const localPreview = 'unity/FutureCity/AvatarV3HeightPreview/index.html';
  const assets = !verification && process.env.NODE_ENV === 'development' && existsSync(join(process.cwd(), 'public', localPreview))
    ? { ...V3_UNIFIED_ASSETS, previewSrc: `/${localPreview}?mode=preview` }
    : V3_UNIFIED_ASSETS;

  return (
    <main className="avatar-page avatar-v3-page" data-avatar-route={verification ? 'verification' : 'standard'}>
      <header className="avatar-header">
        <div className="avatar-header-left">
          <Logo priority />
          <h1 className="avatar-header-title">アバター編集</h1>
        </div>
        <div className="avatar-header-actions">
          {user ? <>
            <span>{profile?.nickname || '利用者'}さんでログイン中</span>
            <Link href="/account" className="avatar-btn-secondary">マイページ</Link>
          </> : <Link href="/login" className="avatar-btn-secondary">ログインしてください</Link>}
          <Link href="/" className="avatar-btn-secondary">TOPへ戻る</Link>
        </div>
      </header>
      <div className="avatar-v3-nav-banner">
        <span className="avatar-v3-nav-desc">{currentModeLabel}</span>
        <div className="avatar-v3-nav-links" aria-label="アバターの表示">
          <Link href={route} className={`avatar-v3-pill ${!selectedGender ? 'active' : ''}`} aria-current={!selectedGender ? 'page' : undefined}>全6体</Link>
          <Link href={`${route}?avatarGenderFixture=male`} className={`avatar-v3-pill ${selectedGender === 'male' ? 'active' : ''}`} aria-current={selectedGender === 'male' ? 'page' : undefined}>男性</Link>
          <Link href={`${route}?avatarGenderFixture=female`} className={`avatar-v3-pill ${selectedGender === 'female' ? 'active' : ''}`} aria-current={selectedGender === 'female' ? 'page' : undefined}>女性</Link>
        </div>
      </div>
      <AvatarCustomizer
        key={ownerId}
        ownerId={ownerId}
        canSave={!!user}
        accountAvatar={user ? accountAvatarForProfile(user.id, profile ?? null) : null}
        genderState={genderState}
        assets={assets}
        allCandidatesMode={!selectedGender}
      />
    </main>
  );
}
