import type {Metadata} from 'next';
import Link from 'next/link';
import {redirect} from 'next/navigation';
import {Logo} from '../../components/Logo';
import {ProfileEditForm} from '../../components/ProfileEditForm';
import {accountDestinationHref, accountFlowHref, profileReturn} from '../../../shared/account-navigation';
import {getCurrentUser} from '../../../server/auth/server';
import {accountProfileFromUser} from '../../../server/account/profile-store';
import './account-edit.css';

export const metadata:Metadata={title:'プロフィール編集 | ミライフ ME LIFE',robots:{index:false,follow:false}};

export default async function ProfileEditPage({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
 const next = profileReturn((await searchParams).next);
 const loginHref = accountFlowHref('/login', 'profile', next);
 const user = await getCurrentUser();
 if (!user) redirect(loginHref);
 const cancelHref = next === 'ai-navi' || next === 'plaza-navi' ? accountDestinationHref(next) : '/account';
 const backLabel = next === 'ai-navi' || next === 'plaza-navi' ? '← 未来ナビへ戻る' : '← マイページへ';
 return <div className="profile-edit-shell">
  <header className="profile-edit-header">
   <Logo priority />
   <span className="profile-edit-caption">あなたの「好き」を、今のあなたに。</span>
   <Link className="profile-edit-back" href={cancelHref}>{backLabel}</Link>
  </header>
  <main className="profile-edit-main">
   <ProfileEditForm
    initialProfile={accountProfileFromUser(user)}
    loginHref={loginHref}
    savedHref={next ? accountDestinationHref(next) : '/account?updated=1'}
    cancelHref={cancelHref}
    editingInterests={next === 'ai-navi' || next === 'plaza-navi'}
    cancelRequiresProfile={next === 'plaza-navi'}
   />
  </main>
  <footer className="profile-edit-footer"><span>ME LIFE</span> 小さな一歩が、未来を変える。</footer>
 </div>;
}
