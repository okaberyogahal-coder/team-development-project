import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {accountFlowHref} from '../../../shared/account-navigation';
import {materialDestination, materialFiles} from '../../../shared/materials';
import {getCurrentAccountIdentity} from '../../../server/auth/server';
import {getDatabase} from '../../../server/db/client';
import {materialFileSelect, publishedMaterial, readyMaterialFile} from '../../../server/materials/store';
import {pilotLesson, pilotQuestions, readPilotModelConfig, readPilotProgress} from '../../../server/ai-instructor/pilot';
import {MaterialPlayer} from '../MaterialPlayer';
import {MaterialStudy} from '../MaterialStudy';

export default async function MaterialPage({params, searchParams}: {
  params: Promise<{id: string}>;
  searchParams: Promise<{section?: string | string[]; from?: string | string[]}>;
}) {
  const {id} = await params;
  const query = await searchParams;
  const destination = materialDestination(id, query.section, query.from);
  if (!destination) notFound();
  const identity = await getCurrentAccountIdentity();
  if (!identity) redirect(accountFlowHref('/login', 'material-detail', undefined, destination));
  const db = getDatabase();
  const item = await db.learningMaterial.findFirst({where: {id: destination.id, ...publishedMaterial}, select: {
    id: true, title: true, description: true, kind: true, category: true, version: true, media: {select: materialFileSelect},
    author: {select: {profile: {select: {nickname: true}}}},
  }});
  if (!item) notFound();
  const file = readyMaterialFile(item.kind, item.media);
  const lesson = file && pilotLesson(item.id, item.version);
  const progress = lesson ? await readPilotProgress(db, identity.userId, lesson).catch(() => null) : null;
  const model = lesson ? readPilotModelConfig() : null;
  const player = file ? <MaterialPlayer id={item.id} mediaId={file.id} kind={item.kind} title={item.title} />
    : <p>この教材はファイルを閲覧できる状態になっていません。</p>;
  return <article className={lesson ? 'materials-detail materials-with-study' : 'materials-detail'}>
    <nav className="materials-breadcrumb" aria-label="教材詳細の移動">
      <Link className="materials-back-pill" href="/materials">← 教材一覧</Link>
      {destination.from && <Link className="materials-back-pill" href={destination.from === 'plaza' ? '/plaza?navi=1' : '/ai-navi'}>未来ナビへ戻る</Link>}
    </nav>
    <div className="materials-detail-head">
      <div className="materials-badges">
        <span className="materials-badge materials-badge-category">{item.category}</span>
        <span className={`materials-badge materials-badge-${item.kind.toLowerCase()}`}>{materialFiles[item.kind].label}</span>
        <span className="materials-author-pill">作成：{item.author.profile?.nickname ?? 'ミライフ会員'}</span>
      </div>
      <h1>{item.title}</h1>
      <p className="materials-description">{item.description}</p>
    </div>
    {destination.section && !lesson && <p className="materials-callout" role="status">現在利用できる版の教材を表示しています。</p>}
    {lesson && !progress && <p className="materials-alert" role="alert">学習記録を読み込めませんでした。教材は引き続き閲覧できます。</p>}
    {lesson ? <MaterialStudy key={`${lesson.id}:${lesson.version}`} lesson={lesson} questions={pilotQuestions()}
      initialProgress={progress ?? {sectionId: null, results: {}}} progressLoaded={Boolean(progress)} requestedSection={destination.section} from={destination.from}
      provider={model?.apiKey && model.model ? model.provider ?? null : null}>{player}</MaterialStudy> : player}
  </article>;
}
