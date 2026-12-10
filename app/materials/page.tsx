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
    <div className="materials-page-head">
      <div>
        <p className="materials-eyebrow">LEARNING LIBRARY</p>
        <h1>教材を探す</h1>
        <p className="materials-lead">みんなの知恵や趣味のコツを、動画や資料から自分のペースで学べます。</p>
      </div>
      <Link className="materials-button materials-secondary" href="/materials/manage/new">教材を投稿する <span aria-hidden="true">＋</span></Link>
    </div>
    <nav className="materials-filters" aria-label="教材の分類">
      <Link href="/materials" aria-current={!category ? 'page' : undefined}>すべて</Link>
      {materialCategories.map(value => <Link key={value} href={`/materials?category=${encodeURIComponent(value)}`}
        aria-current={value === category ? 'page' : undefined}>{value}</Link>)}
    </nav>
    {items.length ? <ul className="materials-list">
      {items.slice(0, pageSize).map(item => <li key={item.id} className="materials-card">
        <div className="materials-badges">
          <span className="materials-badge materials-badge-category">{item.category}</span>
          <span className={`materials-badge materials-badge-${item.kind.toLowerCase()}`}>{materialFiles[item.kind].label}</span>
        </div>
        <h2><Link href={`/materials/${item.id}`}>{item.title}</Link></h2>
        <p className="materials-excerpt">{item.description}</p>
        <div className="materials-card-foot">
          <span className="materials-author">{item.author.profile?.nickname ?? 'ミライフ会員'}</span>
          <span className="materials-card-more" aria-hidden="true">ひらく →</span>
        </div>
      </li>)}
    </ul> : <div className="materials-empty">
      <p>表示できる公開教材がありません。</p>
      <div className="materials-actions">
        {category ? <Link className="materials-button materials-secondary" href="/materials">すべての分類を表示する</Link>
          : <Link className="materials-button" href="/materials/manage/new">新しい教材をつくる</Link>}
      </div>
    </div>}
    {(page > 1 || items.length > pageSize) && <nav className="materials-pagination" aria-label="教材一覧のページ">
      {page > 1 && <Link className="materials-button materials-secondary" href={pageHref(page - 1)}>← 前のページ</Link>}
      {items.length > pageSize && <Link className="materials-button materials-secondary" href={pageHref(page + 1)}>次のページ →</Link>}
    </nav>}
  </>;
}
