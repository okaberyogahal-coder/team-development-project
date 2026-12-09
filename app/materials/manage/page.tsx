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
    <div className="materials-heading">
      <h1>自分の教材</h1>
      <Link className="materials-button" href="/materials/manage/new">新しい教材をつくる</Link>
    </div>
    {materials.length ? <ul className="materials-list">
      {materials.map(item => <li key={item.id}>
        <p className="materials-meta">{materialStatusLabels[item.status]}・{item.category}・{materialFiles[item.kind].label}</p>
        <h2><Link href={`/materials/manage/${item.id}`}>{item.title}</Link></h2>
      </li>)}
    </ul> : <p className="materials-empty">作成した教材はまだありません。</p>}
  </>;
}
