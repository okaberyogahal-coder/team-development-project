import Link from 'next/link';
import {redirect} from 'next/navigation';
import {accountFlowHref} from '../../../shared/account-navigation';
import {materialFiles, materialStatusLabels} from '../../../shared/materials';
import {getCurrentAccountIdentity} from '../../../server/auth/server';
import {getDatabase} from '../../../server/db/client';

export default async function ManageMaterialsPage() {
  const identity = await getCurrentAccountIdentity();
  if (!identity) redirect(accountFlowHref('/login', 'materials-manage'));
  const materials = await getDatabase().learningMaterial.findMany({
    where: {authorId: identity.userId, deletedAt: null}, orderBy: [{updatedAt: 'desc'}, {id: 'asc'}], take: 200,
    select: {id: true, title: true, category: true, kind: true, status: true},
  });
  return <>
    <div className="materials-page-head">
      <div>
        <p className="materials-eyebrow">MY MATERIALS</p>
        <h1>自分の教材</h1>
        <p className="materials-lead">作成した下書きや公開中の教材を管理・編集できます。</p>
      </div>
      <Link className="materials-button" href="/materials/manage/new">新しい教材をつくる</Link>
    </div>
    {materials.length ? <ul className="materials-list">
      {materials.map(item => <li key={item.id} className="materials-card">
        <div className="materials-badges">
          <span className={`materials-badge materials-status-${item.status.toLowerCase()}`}>{materialStatusLabels[item.status]}</span>
          <span className="materials-badge materials-badge-category">{item.category}</span>
          <span className={`materials-badge materials-badge-${item.kind.toLowerCase()}`}>{materialFiles[item.kind].label}</span>
        </div>
        <h2><Link href={`/materials/manage/${item.id}`}>{item.title}</Link></h2>
        <div className="materials-card-foot">
          <span className="materials-card-more" aria-hidden="true">編集する →</span>
        </div>
      </li>)}
    </ul> : <div className="materials-empty">
      <p>作成した教材はまだありません。</p>
      <div className="materials-actions">
        <Link className="materials-button" href="/materials/manage/new">最初の教材をつくる</Link>
      </div>
    </div>}
  </>;
}
