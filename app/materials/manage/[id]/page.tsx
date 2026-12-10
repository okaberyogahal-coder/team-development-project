import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {accountFlowHref} from '../../../../shared/account-navigation';
import {materialIdPattern} from '../../../../shared/materials';
import {getCurrentAccountIdentity} from '../../../../server/auth/server';
import {getDatabase} from '../../../../server/db/client';
import {editableMaterial, readOwnedMaterial} from '../../../../server/materials/store';
import {MaterialEditor} from '../MaterialEditor';

export default async function EditMaterialPage({params, searchParams}: {
  params: Promise<{id: string}>; searchParams: Promise<{saved?: string}>;
}) {
  const identity = await getCurrentAccountIdentity();
  if (!identity) redirect(accountFlowHref('/login', 'materials-manage'));
  const {id} = await params;
  const creating = id === 'new';
  const existing = materialIdPattern.test(id) ? await readOwnedMaterial(getDatabase(), identity.userId, id) : null;
  if (!creating && !existing) notFound();
  return <>
    <div className="materials-breadcrumb">
      <Link className="materials-back-pill" href="/materials/manage">← 自分の教材</Link>
    </div>
    <div className="materials-page-head materials-editor-head">
      <div>
        <p className="materials-eyebrow">MATERIAL EDITOR</p>
        <h1>{creating ? '新しい教材' : '教材を編集'}</h1>
        <p className="materials-lead">{creating ? '教材の情報を下書き保存してから、動画やPDFファイルを送信して公開できます。' : '内容の更新、ファイルの差し替え、公開状態の切り替えを行えます。'}</p>
      </div>
    </div>
    <MaterialEditor key={id} initial={existing && editableMaterial(existing)} created={(await searchParams).saved === '1'} />
  </>;
}
