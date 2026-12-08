import { headers } from 'next/headers';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { isLocalDemoUrl } from '../../server/ai-navi/demo-handler';
import { readNaviModelConfig } from '../../server/ai-navi/model-config';
import { getCurrentAccountIdentity } from '../../server/auth/server';
import {LocalDemoWorkspace} from './LocalDemoWorkspace';
import {NaviContent} from './NaviContent';
import {accountFlowHref} from '../../shared/account-navigation';
import './demo.css';

export const dynamic='force-dynamic';
export const metadata: Metadata = {title: 'AI未来ナビ | ミライフ', robots: {index: false, follow: false}};

export default async function AiNaviPage() {
  if (process.env.NODE_ENV === 'development' && process.env.MILIFE_AI_NAVI_DEMO === 'local') {
    const host = (await headers()).get('host');
    if (!host || !isLocalDemoUrl(`http://${host}`)) notFound();
    const provider = readNaviModelConfig('demo').provider ?? 'openai';
    return <LocalDemoWorkspace provider={provider} />;
  }
  if (!await getCurrentAccountIdentity()) redirect(accountFlowHref('/login', 'ai-navi'));
  return <main className="navi-page">
    <div>
      <Link href="/plaza">← 広場へ</Link>
      <h1>AI未来ナビ</h1>
      <NaviContent />
    </div>
  </main>;
}
