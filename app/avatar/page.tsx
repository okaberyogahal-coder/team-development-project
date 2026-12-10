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
      <AvatarCustomizer
        key={user.id}
        ownerId={user.id}
        accountAvatar={accountAvatarForProfile(user.id, profile)}
        genderState={genderState}
        assets={V3_UNIFIED_ASSETS}
        initialPreviewAvailable={initialPreviewAvailable}
        allCandidatesMode={!selectedGender}
        showModelFilter
        initialGenderFilter={selectedGender ?? 'all'}
        saveToAccount={!entry}
      />
    </div>
  );
}
