import { headers } from 'next/headers';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { isLocalDemoUrl } from '../../server/ai-navi/demo-handler';
import { buildNaviDataResponse } from '../../server/ai-navi/handler';
import { readNaviModelConfig } from '../../server/ai-navi/model-config';
import { readNaviData } from '../../server/ai-navi/store';
import { getCurrentAccountIdentity } from '../../server/auth/server';
import { getDatabase } from '../../server/db/client';
import { Logo } from '../components/Logo';
import { LocalDemoWorkspace } from './LocalDemoWorkspace';
import { NaviContent } from './NaviContent';
import { accountFlowHref } from '../../shared/account-navigation';
import './navi.css';

export const dynamic='force-dynamic';
export const metadata: Metadata = {title: 'AI未来ナビ | ミライフ', robots: {index: false, follow: false}};

export default async function AiNaviPage() {
  if (process.env.NODE_ENV === 'development' && process.env.MILIFE_AI_NAVI_DEMO === 'local') {
    const host = (await headers()).get('host');
    if (!host || !isLocalDemoUrl(`http://${host}`)) notFound();
    const provider = readNaviModelConfig('demo').provider ?? 'openai';
    return <LocalDemoWorkspace provider={provider} />;
  }
  const identity = await getCurrentAccountIdentity();
  if (!identity) redirect(accountFlowHref('/login', 'ai-navi'));
  const config = readNaviModelConfig('account');
  const initialData = await readNaviData(getDatabase(), identity.userId, undefined, {popularityCacheTtlMs: 60_000})
    .then(data => buildNaviDataResponse(identity, data, config))
    .catch(() => null);
  return <div className="navi-shell">
    <header className="navi-header">
      <Logo priority />
      <span className="navi-header-caption">次の一歩を、いっしょに見つけよう。</span>
      <nav className="navi-header-nav" aria-label="主要ページ">
        <Link href="/account">マイページ</Link>
        <Link href="/materials">教材を探す</Link>
        <Link href="/friends">フレンド</Link>
        <Link className="navi-header-cta" href="/plaza">広場に入る <span aria-hidden="true">↗</span></Link>
      </nav>
    </header>
    <main className="navi-page">
      <div className="navi-container">
        <section className="navi-hero" aria-labelledby="navi-page-title">
          <div className="navi-hero-copy">
            <p className="navi-eyebrow">AI FUTURE NAVI</p>
            <h1 id="navi-page-title">AI未来ナビ</h1>
            <p className="navi-hero-lead">これまでの学習記録や興味をもとに、次に試してみたいテーマと最初の一歩を提案します。</p>
          </div>
          <div className="navi-hero-mascot" aria-hidden="true">
            <span className="navi-speech-bubble">気になる質問を選んでみてね！</span>
            <Image src="/images/plaza-navi-pet.webp" alt="" width={112} height={132} priority unoptimized />
          </div>
        </section>
        <NaviContent initialData={initialData} layout="page" />
      </div>
    </main>
    <footer className="navi-footer"><span>ME LIFE</span> 小さな一歩が、未来を変える。</footer>
  </div>;
}
