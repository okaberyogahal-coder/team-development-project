import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ageBadge } from '../../shared/profile-demographics';
import { getCurrentUser } from '../../server/auth/server';
import { accountAvatarForProfile } from '../../server/account/avatar-store';
import { getRegisteredAvatarGender, type AvatarGenderState } from '../../shared/avatar-candidates';
import { V3_UNIFIED_ASSETS } from '../../shared/avatar-development-assets';
import { Logo } from '../components/Logo';
import { AvatarCustomizer } from './AvatarCustomizer';
import { accountFlowHref, profileEditHref } from '../../shared/account-navigation';
import './avatar.css';

export const metadata: Metadata = {
  title: 'アバター作成・編集 | ミライフ',
  description: '自分らしい3Dアバターに着せ替えて、未来都市ミライフへ参加しましょう。',
};

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AvatarPage({ searchParams }: Props) {
  const query = await searchParams;
  const entry = query.next === 'plaza';
  const destination = entry ? 'avatar-plaza' : 'avatar';
  const user = await getCurrentUser();
  if (!user) redirect(accountFlowHref('/login', destination));
  const { profile } = user;
  if (!profile || (profile.gender !== 'male' && profile.gender !== 'female') || !ageBadge(profile.age)) redirect(profileEditHref(destination));

  const fixture = query.avatarGenderFixture;
  const selectedGender = fixture === 'male' || fixture === 'female' ? fixture : undefined;
  const registered = getRegisteredAvatarGender();
  const genderState: AvatarGenderState = selectedGender
    ? { status: 'ready', gender: selectedGender, source: 'selection' }
    : registered.status === 'ready'
      ? registered
      : { status: 'ready', gender: profile.gender, source: 'profile' };
  const currentModeLabel = selectedGender === 'male'
    ? '男性用（若者・大人・シニア）'
    : selectedGender === 'female'
      ? '女性用（若者・大人・シニア）'
      : '男女6体';
  const avatarFilterHref = (gender?: 'male' | 'female') => {
    const filter = new URLSearchParams();
    if (entry) filter.set('next', 'plaza');
    if (gender) filter.set('avatarGenderFixture', gender);
    return filter.size ? `/avatar?${filter}` : '/avatar';
  };

  const previewPath = V3_UNIFIED_ASSETS.previewSrc.split('?')[0].replace(/^\/+/, '');
  const initialPreviewAvailable = existsSync(join(process.cwd(), 'public', previewPath));

  return (
    <div className="avatar-page avatar-v3-page">
      <header className="avatar-header">
        <div className="avatar-header-left">
          <Logo priority />
          <h1 className="avatar-header-title">アバター編集</h1>
        </div>
        <div className="avatar-header-actions">
          <span>{profile.nickname || '利用者'}さんでログイン中</span>
          <Link href={entry ? '/plaza' : '/account'} className="avatar-btn-secondary">{entry ? '編集せずに広場へ' : 'マイページへ戻る'}</Link>
        </div>
      </header>
      <div className="avatar-v3-nav-banner">
        <span className="avatar-v3-nav-desc">表示するモデル：{currentModeLabel}</span>
        <div className="avatar-v3-nav-links" role="group" aria-label="アバターの表示">
          <Link href={avatarFilterHref()} className={`avatar-v3-pill ${!selectedGender ? 'active' : ''}`} aria-current={!selectedGender ? 'page' : undefined}>全6体</Link>
          <Link href={avatarFilterHref('male')} className={`avatar-v3-pill ${selectedGender === 'male' ? 'active' : ''}`} aria-current={selectedGender === 'male' ? 'page' : undefined}>男性</Link>
          <Link href={avatarFilterHref('female')} className={`avatar-v3-pill ${selectedGender === 'female' ? 'active' : ''}`} aria-current={selectedGender === 'female' ? 'page' : undefined}>女性</Link>
        </div>
      </div>
      <AvatarCustomizer
        key={user.id}
        ownerId={user.id}
        accountAvatar={accountAvatarForProfile(user.id, profile)}
        genderState={genderState}
        assets={V3_UNIFIED_ASSETS}
        initialPreviewAvailable={initialPreviewAvailable}
        allCandidatesMode={!selectedGender}
        saveToAccount={!entry}
      />
    </div>
  );
}
