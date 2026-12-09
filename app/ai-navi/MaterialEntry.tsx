'use client';

import Link from 'next/link';
import {useEffect, useState} from 'react';
import type {Material} from '../../server/ai-navi/types';
import {materialHref, type MaterialSource} from '../../shared/materials';

type MaterialDetail = {title: string; description: string; category: string; kind: 'VIDEO' | 'DOCUMENT'};

function MaterialDetails({id, loginHref, from}: {id: string; loginHref: string; from: MaterialSource}) {
  const [detail, setDetail] = useState<MaterialDetail | null>(null);
  const [problem, setProblem] = useState<401 | 404 | 503 | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/ai-navi/materials/${encodeURIComponent(id)}`, {signal: controller.signal, cache: 'no-store'});
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 404) {
          setProblem(response.status);
          return;
        }
        if (!response.ok) throw new Error('Cannot load material');
        const material: MaterialDetail = await response.json();
        if (!controller.signal.aborted) setDetail(material);
      } catch {
        if (!controller.signal.aborted) setProblem(503);
      }
    }
    void load();
    return () => controller.abort();
  }, [id, attempt]);

  if (problem === 401) return <p role="alert"><Link href={loginHref}>ログインして教材を確認する</Link></p>;
  if (problem === 404) return <p role="status">この教材は現在公開されていません。</p>;
  if (problem) return <div>
    <p role="alert">教材を読み込めませんでした。</p>
    <button type="button" className="navi-action" onClick={() => {setProblem(null); setAttempt(value => value + 1);}}>再試行</button>
  </div>;
  if (!detail) return <p role="status">教材を読み込んでいます…</p>;
  return <div>
    <p><strong>{detail.title}</strong></p>
    <p>{detail.category} · {detail.kind === 'VIDEO' ? '動画' : '資料'}</p>
    <p>{detail.description}</p>
    <p><Link href={materialHref({id, from})}>教材を開く</Link></p>
  </div>;
}

export function MaterialEntry({material, loginHref, from = 'navi'}: {material: Pick<Material, 'id' | 'title'>; loginHref: string; from?: MaterialSource}) {
  const [hasOpened, setHasOpened] = useState(false);
  return <details className="navi-related" onToggle={event => { if (event.currentTarget.open) setHasOpened(true); }}>
    <summary>{material.title}の詳細</summary>
    {hasOpened && <MaterialDetails id={material.id} loginHref={loginHref} from={from}/>}
  </details>;
}
