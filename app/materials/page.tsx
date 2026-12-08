import Link from 'next/link';
import {redirect} from 'next/navigation';
import {accountFlowHref} from '../../shared/account-navigation';
import {materialCategories, materialFiles} from '../../shared/materials';
import {getCurrentAccountIdentity} from '../../server/auth/server';
import {getDatabase} from '../../server/db/client';
import {publishedMaterial} from '../../server/materials/store';

export default async function MaterialsPage({searchParams}: {searchParams: Promise<{category?: string; page?: string}>}) {
  if (!await getCurrentAccountIdentity()) redirect(accountFlowHref('/login', 'materials'));
  const search = await searchParams;
  const category = materialCategories.find(value => value === search.category);
  const page = typeof search.page === 'string' && /^\d{1,5}$/.test(search.page) ? Math.max(1, Number(search.page)) : 1;
  const pageSize = 24;
  const items = await getDatabase().learningMaterial.findMany({
    where: {...publishedMaterial, ...(category && {category})},
    orderBy: [{createdAt: 'desc'}, {id: 'desc'}], skip: (page - 1) * pageSize, take: pageSize + 1,
    select: {id: true, title: true, description: true, category: true, kind: true, author: {select: {profile: {select: {nickname: true}}}}},
  });
  const pageHref = (number: number) => `/materials?${new URLSearchParams({...(category && {category}), page: String(number)})}`;
  return <>
    <h1>教材を探す</h1>
    <nav className="materials-filters" aria-label="教材の分類">
      <Link href="/materials" aria-current={!category ? 'page' : undefined}>すべて</Link>
      {materialCategories.map(value => <Link key={value} href={`/materials?category=${encodeURIComponent(value)}`}
        aria-current={value === category ? 'page' : undefined}>{value}</Link>)}
    </nav>
    {items.length ? <ul className="materials-list">
      {items.slice(0, pageSize).map(item => <li key={item.id}>
        <p className="materials-meta">{item.category}・{materialFiles[item.kind].label}・{item.author.profile?.nickname ?? 'ミライフ会員'}</p>
        <h2><Link href={`/materials/${item.id}`}>{item.title}</Link></h2>
        <p className="materials-excerpt">{item.description}</p>
      </li>)}
    </ul> : <p className="materials-empty">表示できる公開教材がありません。</p>}
    {(page > 1 || items.length > pageSize) && <nav className="materials-actions" aria-label="教材一覧のページ">
      {page > 1 && <Link href={pageHref(page - 1)}>前のページ</Link>}
      {items.length > pageSize && <Link href={pageHref(page + 1)}>次のページ</Link>}
    </nav>}
  </>;
}
