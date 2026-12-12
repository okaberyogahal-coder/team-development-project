import type {ReactNode} from 'react';
import Link from 'next/link';
import {redirect} from 'next/navigation';
import {accountFlowHref} from '../../shared/account-navigation';
import {materialCategories, materialFiles} from '../../shared/materials';
import {getCurrentAccountIdentity} from '../../server/auth/server';
import {getDatabase} from '../../server/db/client';
import {publishedMaterial} from '../../server/materials/store';

const categoryMeta: Record<string, {tone: string; icon: ReactNode}> = {
  '趣味': {
    tone: 'hobby',
    icon: <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3a9 9 0 0 0 0 18h1.5a2 2 0 0 0 1.4-3.4 1.5 1.5 0 0 1 1.1-2.6H18a3 3 0 0 0 3-3c0-4.9-4-9-9-9Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><circle cx="7.5" cy="11.5" r="1.2" fill="currentColor"/><circle cx="10.5" cy="7.8" r="1.2" fill="currentColor"/><circle cx="15" cy="8.2" r="1.2" fill="currentColor"/></svg>,
  },
  '暮らしの知恵': {
    tone: 'life',
    icon: <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 20v-7m0 0c0-4.2 3-7 7-7 0 4.5-2.6 7-7 7Zm0 0c0-3.5-2.4-6-6-6 0 3.8 2.2 6 6 6Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  },
  '仕事': {
    tone: 'work',
    icon: <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="3.5" y="7" width="17" height="12.5" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.8"/><path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7M3.5 12.2h17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>,
  },
  'デジタル': {
    tone: 'digital',
    icon: <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="4" y="5" width="16" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8"/><path d="M2.5 19h19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>,
  },
};

export default async function MaterialsPage({searchParams}: {searchParams: Promise<{category?: string; page?: string}>}) {
  const identity = await getCurrentAccountIdentity();
  if (!identity) redirect(accountFlowHref('/login', 'materials'));
  const search = await searchParams;
  const category = materialCategories.find(value => value === search.category);
  const page = typeof search.page === 'string' && /^\d{1,5}$/.test(search.page) ? Math.max(1, Number(search.page)) : 1;
  const pageSize = 24;
  const db = getDatabase();
  const items = await db.learningMaterial.findMany({
    where: {...publishedMaterial, ...(category && {category})},
    orderBy: [{createdAt: 'desc'}, {id: 'desc'}], skip: (page - 1) * pageSize, take: pageSize + 1,
    select: {id: true, title: true, description: true, category: true, kind: true, author: {select: {profile: {select: {nickname: true}}}}},
  });
  const visibleItems = items.slice(0, pageSize);
  const progressRows = visibleItems.length
    ? await db.materialProgress.findMany({
      where: {userId: identity.userId, materialId: {in: visibleItems.map(item => item.id)}},
      select: {materialId: true, status: true},
    }).catch(() => [])
    : [];
  const progressByMaterial = new Map(progressRows.map(row => [row.materialId, row.status]));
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
      {materialCategories.map(value => {
        const meta = categoryMeta[value];
        return <Link key={value} href={`/materials?category=${encodeURIComponent(value)}`}
          aria-current={value === category ? 'page' : undefined} className={meta ? `materials-filter-${meta.tone}` : undefined}>
          {meta && <span className="materials-filter-icon" aria-hidden="true">{meta.icon}</span>}
          {value}
        </Link>;
      })}
    </nav>
    {visibleItems.length ? <ul className="materials-list">
      {visibleItems.map((item, index) => {
        const meta = categoryMeta[item.category] ?? categoryMeta['仕事'];
        const studyStatus = progressByMaterial.get(item.id);
        return <li key={item.id} className={`materials-card materials-catalog-card materials-tone-${meta.tone}`} style={{animationDelay: `${Math.min(index, 5) * 45}ms`}}>
          <div className="materials-card-cover">
            <span className="materials-cover-icon" aria-hidden="true">{meta.icon}</span>
            <span className="materials-cover-category">{item.category}</span>
            <div className="materials-cover-tags">
              {studyStatus === 'COMPLETED' && <span className="materials-progress-stamp is-completed">✓ 受講完了</span>}
              {studyStatus === 'IN_PROGRESS' && <span className="materials-progress-stamp is-progress">学び中</span>}
              <span className={`materials-badge materials-badge-${item.kind.toLowerCase()}`}>{materialFiles[item.kind].label}</span>
            </div>
          </div>
          <div className="materials-card-body">
            <h2><Link href={`/materials/${item.id}`}>{item.title}</Link></h2>
            <p className="materials-excerpt">{item.description}</p>
            <div className="materials-card-foot">
              <span className="materials-author">{item.author.profile?.nickname ?? 'ミライフ会員'}</span>
              <span className="materials-card-more" aria-hidden="true">ひらく →</span>
            </div>
          </div>
        </li>;
      })}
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
