import {materialHref, type MaterialDestination} from './materials';

const destinations = {
  account: '/account',
  profile: '/account/edit',
  plaza: '/plaza',
  'plaza-navi': '/plaza?navi=1',
  'ai-navi': '/ai-navi',
  materials: '/materials',
  'material-detail': '/materials',
  'materials-manage': '/materials/manage',
  friends: '/friends',
  'friend-requests': '/friends?section=incoming#incoming-title',
  avatar: '/avatar',
  'avatar-plaza': '/avatar?next=plaza',
} as const;

export type AccountDestination = keyof typeof destinations;
type ProfileReturn = 'plaza' | 'plaza-navi' | 'ai-navi' | 'avatar' | 'avatar-plaza';

export function accountDestination(value: unknown): AccountDestination | undefined {
  if (typeof value === 'string' && Object.hasOwn(destinations, value)) {
    return value as AccountDestination;
  }
}

export function profileReturn(value: unknown): ProfileReturn | undefined {
  if (value === 'plaza' || value === 'plaza-navi' || value === 'ai-navi' ||
      value === 'avatar' || value === 'avatar-plaza') return value;
}

export function accountFlowHref(page: '/login' | '/signup', next?: AccountDestination, after?: ProfileReturn, material?: MaterialDestination) {
  if (!next) return page;
  if (next === 'material-detail' && material) {
    const query = new URLSearchParams({next, material: material.id});
    if (material.section) query.set('section', material.section);
    if (material.from) query.set('from', material.from);
    return `${page}?${query}`;
  }
  return next === 'profile' && after
    ? `${page}?next=profile&after=${after}`
    : `${page}?next=${next}`;
}

export function profileEditHref(next?: ProfileReturn) {
  return next ? `/account/edit?next=${next}` : '/account/edit';
}

export function accountDestinationHref(next: AccountDestination, after?: ProfileReturn, material?: MaterialDestination) {
  if (next === 'material-detail' && material) return materialHref(material);
  return next === 'profile' ? profileEditHref(after) : destinations[next];
}

export function accountDestinationLabel(next: AccountDestination) {
  switch (next) {
    case 'account': return 'マイページへ';
    case 'profile': return 'プロフィールを編集する';
    case 'plaza': return '広場に入る';
    case 'plaza-navi':
    case 'ai-navi': return '未来ナビを開く';
    case 'materials': return '教材を探す';
    case 'material-detail': return '教材を開く';
    case 'materials-manage': return '自分の教材を管理する';
    case 'friends': return 'フレンドを開く';
    case 'friend-requests': return '届いた申請を確認する';
    case 'avatar':
    case 'avatar-plaza': return 'アバターを編集する';
  }
}
