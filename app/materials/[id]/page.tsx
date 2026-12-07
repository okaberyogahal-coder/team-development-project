import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {accountFlowHref} from '../../../shared/account-navigation';
import {materialFiles, materialIdPattern} from '../../../shared/materials';
import {getCurrentUser} from '../../../server/auth/server';
import {getDatabase} from '../../../server/db/client';
import {materialFileSelect, publishedMaterial, readyMaterialFile} from '../../../server/materials/store';
import {MaterialPlayer} from '../MaterialPlayer';

export default async function MaterialPage({params}: {params: Promise<{id: string}>}) {
  if (!await getCurrentUser()) redirect(accountFlowHref('/login', 'materials'));
  const {id} = await params;
  if (!materialIdPattern.test(id)) notFound();
  const item = await getDatabase().learningMaterial.findFirst({where: {id, ...publishedMaterial}, select: {
    id: true, title: true, description: true, kind: true, category: true, media: {select: materialFileSelect},
    author: {select: {profile: {select: {nickname: true}}}},
  }});
  if (!item) notFound();
  const file = readyMaterialFile(item.kind, item.media);
  return <article className="materials-detail">
    <Link href="/materials">← 教材一覧</Link>
    <p className="materials-meta">{item.category}・{materialFiles[item.kind].label}・{item.author.profile?.nickname ?? 'ミライフ会員'}</p>
    <h1>{item.title}</h1>
    <p className="materials-description">{item.description}</p>
    {file ? <MaterialPlayer id={item.id} mediaId={file.id} kind={item.kind} title={item.title} />
      : <p>この教材はファイルを閲覧できる状態になっていません。</p>}
  </article>;
}
