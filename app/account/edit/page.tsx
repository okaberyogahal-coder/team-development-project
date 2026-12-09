import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {AuthShell} from '../../components/AuthShell';
import {ProfileEditForm} from '../../components/ProfileEditForm';
import {accountDestinationHref, accountFlowHref, profileReturn} from '../../../shared/account-navigation';
import {getCurrentUser} from '../../../server/auth/server';
import {accountProfileFromUser} from '../../../server/account/profile-store';

export const metadata:Metadata={title:'プロフィール編集 | ミライフ ME LIFE',robots:{index:false,follow:false}};

export default async function ProfileEditPage({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
 const next = profileReturn((await searchParams).next);
 const loginHref = accountFlowHref('/login', 'profile', next);
 const user = await getCurrentUser();
 if (!user) redirect(loginHref);
 const cancelHref = next === 'ai-navi' || next === 'plaza-navi' ? accountDestinationHref(next) : '/account';
 return <AuthShell><ProfileEditForm
  initialProfile={accountProfileFromUser(user)}
  loginHref={loginHref}
  savedHref={next ? accountDestinationHref(next) : '/account?updated=1'}
  cancelHref={cancelHref}
  editingInterests={next === 'ai-navi' || next === 'plaza-navi'}
  cancelRequiresProfile={next === 'plaza-navi'}
 /></AuthShell>;
}
