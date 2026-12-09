'use client';

import Link from 'next/link';
import {useEffect, useRef, useState} from 'react';
import {hasNaviEvidence, naviQuestionIds, naviQuestions, type NaviQuestion} from '../../shared/ai-navi-questions';
import type {NaviDataResponse, Suggestion} from '../../server/ai-navi/types';
import {accountFlowHref, profileEditHref} from '../../shared/account-navigation';
import {MaterialEntry} from './MaterialEntry';
import type {MaterialSource} from '../../shared/materials';
import './navi.css';

const dateFormat = new Intl.DateTimeFormat('ja-JP', {timeZone: 'Asia/Tokyo', dateStyle: 'medium'});
const basisLabels = {
  history: '学習履歴から',
  interest: '登録した関心から',
  popularity: 'みらいふ内の人気から',
};

function Results({data, suggestions, loginHref, from}: {data: NaviDataResponse; suggestions: Suggestion[]; loginHref: string; from: MaterialSource}) {
  if (!suggestions.length) return <p>今回はテーマが見つかりませんでした。</p>;

  const materials = new Map(data.materials.map(item => [item.id, item]));
  const evidence = {
    history: new Map(data.history.map(item => [item.id, `${item.title}（${item.kind === 'complete' ? '受講完了' : '閲覧'}）`])),
    interest: new Map(data.interests.map(item => [item.id, item.label])),
    popularity: new Map(data.popularity.items.map(item => [
      item.materialId,
      `${materials.get(item.materialId)?.title}（${Math.round((item.ratio ?? 0) * 100)}%、${item.users}/${data.popularity.activeUsers}人、${dateFormat.format(data.popularity.start)}〜${dateFormat.format(data.popularity.end)}）`,
    ])),
  };

  return <div className="navi-suggestions">
    {suggestions.map(item => <article key={item.theme}>
      <p className="navi-basis">{basisLabels[item.basis]}</p>
      <h3>{item.theme}</h3>
      <p>{item.reason}</p>
      <p className="navi-first-step"><strong>最初に試せること</strong>{item.firstStep}</p>
      <details>
        <summary>提案の根拠</summary>
        <ul>{item.evidenceIds.map(id => <li key={id}>{evidence[item.basis].get(id)}</li>)}</ul>
      </details>
      {item.relatedMaterialIds.map(id => {
        const material = materials.get(id);
        return material && <MaterialEntry key={id} material={material} loginHref={loginHref} from={from}/>;
      })}
    </article>)}
  </div>;
}

export function NaviContent({loginDestination = 'ai-navi', initialData = null}: {loginDestination?: 'ai-navi' | 'plaza-navi'; initialData?: NaviDataResponse | null}) {
  const loginHref = accountFlowHref('/login', loginDestination);
  const from = loginDestination === 'plaza-navi' ? 'plaza' : 'navi';
  const interestsHref = profileEditHref(loginDestination);
  const [data, setData] = useState<NaviDataResponse | null>(initialData);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'guest'>(initialData ? 'ready' : 'loading');
  const [reload, setReload] = useState(0);
  const [pending, setPending] = useState(false);
  const [question, setQuestion] = useState<NaviQuestion>('discover');
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const generation = useRef<AbortController | null>(null);

  useEffect(() => {
    let controller = new AbortController();
    async function load(signal: AbortSignal) {
      try {
        const response = await fetch('/api/ai-navi', {cache: 'no-store', signal});
        if (signal.aborted) return;
        if (response.status === 401) {
          setStatus('guest');
          return;
        }
        if (!response.ok) throw new Error('Cannot load learning data');
        const result: NaviDataResponse = await response.json();
        if (signal.aborted) return;
        setData(result);
        setStatus('ready');
      } catch {
        if (!signal.aborted) setStatus('error');
      }
    }
    function invalidate() {
      controller.abort();
      controller = new AbortController();
      generation.current?.abort();
      generation.current = null;
      setPending(false);
      setData(null);
      setQuestion('discover');
      setSuggestions(null);
      setError('');
      setStatus('loading');
      void load(controller.signal);
    }
    function restored(event: PageTransitionEvent) {
      if (event.persisted) invalidate();
    }
    if (!initialData || reload > 0) void load(controller.signal);
    let channel: BroadcastChannel | undefined;
    try {
      channel = new BroadcastChannel('melife-auth');
      channel.onmessage = event => { if (event.data === 'changed') invalidate(); };
    } catch {
      // The server still verifies the session on every read and generation.
    }
    window.addEventListener('pageshow', restored);
    return () => {
      controller.abort();
      generation.current?.abort();
      generation.current = null;
      window.removeEventListener('pageshow', restored);
      channel?.close();
    };
  }, [initialData, reload]);

  async function propose(selected: NaviQuestion) {
    if (!data?.configured || generation.current || !hasNaviEvidence(selected, data)) return;
    const controller = new AbortController();
    generation.current = controller;
    setPending(true);
    setError('');
    setSuggestions(null);
    try {
      const response = await fetch('/api/ai-navi', {
        method: 'POST', headers: {'Content-Type': 'application/json'}, signal: controller.signal,
        body: JSON.stringify({consent: true, revision: data.questionRevisions[selected], question: selected}),
      });
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (response.status === 401 || response.status === 409) {
        setData(null);
        setStatus(response.status === 401 ? 'guest' : 'loading');
        if (response.status === 409) {
          setError(result.error.message);
          setReload(value => value + 1);
        }
        return;
      }
      if (!response.ok) {
        setError(result.error?.message ?? '提案を取得できませんでした。');
        return;
      }
      setSuggestions(result.suggestions);
    } catch {
      if (!controller.signal.aborted) setError('提案を取得できませんでした。もう一度お試しください。');
    } finally {
      if (generation.current === controller) {
        generation.current = null;
        setPending(false);
      }
    }
  }

  if (status === 'guest') return <div className="navi-content">
    <p>あなたの学習データを使うにはログインしてください。</p>
    <Link className="navi-action" href={loginHref}>ログインする</Link>
  </div>;
  if (status === 'error') return <div className="navi-content">
    <p role="alert">学習データを読み込めませんでした。</p>
    <button className="navi-action" type="button" onClick={() => {
      setStatus('loading');
      setReload(value => value + 1);
    }}>再読み込み</button>
  </div>;
  if (!data) return <div className="navi-content"><p role="status">{error || '学習データを読み込み中…'}</p></div>;

  const hasEvidence = hasNaviEvidence('discover', data);
  const selected = hasNaviEvidence(question, data) ? question : 'discover';
  return <div className="navi-content">
    {!data.interests.length && <p>興味のあるテーマを登録すると、未来ナビの提案に使えます。 <Link href={interestsHref}>興味を登録する</Link></p>}
    <fieldset className="navi-questions" disabled={pending}>
      <legend>どんなことを聞きたいですか？</legend>
      {naviQuestionIds.map(id => {
        const available = hasNaviEvidence(id, data);
        return <label key={id} className="navi-question">
          <input type="radio" name="navi-question" value={id} checked={available && selected === id}
            disabled={!available} aria-labelledby={`navi-question-${id}-label`}
            aria-describedby={!available ? `navi-question-${id}-hint` : undefined}
            onChange={() => {
              setQuestion(id);
              setSuggestions(null);
              setError('');
            }} />
          <span><span id={`navi-question-${id}-label`}>{naviQuestions[id].label}</span>
            {!available && <small id={`navi-question-${id}-hint`}>{naviQuestions[id].unavailable}</small>}
          </span>
        </label>;
      })}
    </fieldset>
    <details className="navi-data">
      <summary>提案に使うデータを確認</summary>
      <h3>学習履歴</h3>
      {data.history.length ? <ul>{data.history.map(item => <li key={item.id}>
        {item.title}（{item.kind === 'complete' ? '受講完了' : '閲覧'}、{dateFormat.format(new Date(item.at))}）
      </li>)}</ul> : <p>参照できる学習履歴はありません。</p>}
      <h3>登録した関心</h3>
      <p>{data.interests.map(item => item.label).join('、') || '登録した関心はありません。'}</p>
      {data.interests.length > 0 && <Link href={interestsHref}>興味を編集する</Link>}
    </details>
    {data.configured && hasEvidence ? <>
      <p id="navi-send-description">実行すると、選んだ質問に必要なデータと公開教材を{data.provider === 'gemini' ? 'Google Gemini' : 'OpenAI'}へ送ります。</p>
      <button className="navi-action" type="button" onClick={() => propose(selected)} disabled={pending} aria-describedby="navi-send-description">
        {pending ? '提案中…' : '同意してナビに聞く'}
      </button>
    </> : <p>{data.configured ? '学習履歴や関心が登録されると、テーマを提案できます。' : 'AI提案は現在準備中です。'}</p>}
    {error && <p className="navi-error" role="alert">{error}</p>}
    <div aria-live="polite">
      {pending && <p>テーマを考えています…</p>}
      {suggestions && <Results data={data} suggestions={suggestions} loginHref={loginHref} from={from} />}
    </div>
    {data.materials.length > 0 && <details className="navi-data">
      <summary>公開教材を見る</summary>
      {data.materials.map(item => <MaterialEntry key={item.id} material={item} loginHref={loginHref} from={from} />)}
    </details>}
  </div>;
}
