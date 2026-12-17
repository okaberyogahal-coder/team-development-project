'use client';

import Link from 'next/link';
import {useEffect, useRef, useState} from 'react';
import type {Material} from '../../server/ai-navi/types';
import {materialHref, type MaterialSource} from '../../shared/materials';

type MaterialDetail = {title: string; description: string; category: string; kind: 'VIDEO' | 'DOCUMENT'};

function MaterialDetails({id, loginHref, from, tutorialSpot}: {
  id: string;
  loginHref: string;
  from: MaterialSource;
  tutorialSpot?: string;
}) {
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
  if (!detail) return <p className="navi-material-status" role="status" data-tutorial-spot={tutorialSpot}>教材を読み込んでいます…</p>;
  return <div className="navi-material-detail">
    <div className="navi-material-badges">
      <span className="navi-material-category">{detail.category}</span>
      <span className={`navi-material-kind navi-material-kind-${detail.kind.toLowerCase()}`}>{detail.kind === 'VIDEO' ? '動画' : '資料'}</span>
    </div>
    <p className="navi-material-title"><strong>{detail.title}</strong></p>
    <p className="navi-material-desc">{detail.description}</p>
    <p className="navi-material-open">
      <Link className="navi-material-link" href={materialHref({id, from})} data-tutorial-spot={tutorialSpot}>
        教材を開く <span aria-hidden="true">→</span>
      </Link>
    </p>
  </div>;
}

export function MaterialEntry({material, loginHref, from = 'navi', autoOpen = false, tutorialSpot}: {
  material: Pick<Material, 'id' | 'title'>;
  loginHref: string;
  from?: MaterialSource;
  autoOpen?: boolean;
  tutorialSpot?: string;
}) {
  const [openedByUser, setOpenedByUser] = useState(false);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const hasOpened = openedByUser || autoOpen;

  useEffect(() => {
    if (autoOpen && detailsRef.current && !detailsRef.current.open) {
      detailsRef.current.open = true;
    }
  }, [autoOpen]);

  return <details
    ref={detailsRef}
    className="navi-related"
    onToggle={event => { if (event.currentTarget.open) setOpenedByUser(true); }}
  >
    <summary>{material.title}の詳細</summary>
    {hasOpened && <MaterialDetails id={material.id} loginHref={loginHref} from={from} tutorialSpot={tutorialSpot} />}
  </details>;
}
