'use client';

import Image from 'next/image';
import Link from 'next/link';
import {useEffect, useMemo, useRef, useState} from 'react';
import {hasNaviEvidence, naviQuestionIds, naviQuestions, type NaviQuestion} from '../../shared/ai-navi-questions';
import type {NaviDataResponse, Suggestion} from '../../server/ai-navi/types';
import {accountFlowHref, profileEditHref} from '../../shared/account-navigation';
import {MaterialEntry} from './MaterialEntry';
import type {MaterialSource} from '../../shared/materials';
import {ThoughtConstellation} from '../components/cinematic/ThoughtConstellation';
import {melifeSound} from '../components/cinematic/MelifeSound';
import {useOptionalTutorial} from '../components/tutorial/TutorialProvider';
import {matchTutorialMockMaterials, TUTORIAL_NAVI_MOCK_SUGGESTIONS} from '../../shared/tutorial-story';
import './navi.css';

function buildTutorialMockSuggestions(materials: readonly {id: string; title: string}[]): Suggestion[] {
  return TUTORIAL_NAVI_MOCK_SUGGESTIONS.map((item, idx) => ({
    theme: item.theme,
    reason: item.reason,
    firstStep: item.firstStep,
    basis: item.basis,
    evidenceIds: item.evidenceLabels.map((_, eIdx) => `tutorial-${idx}-${eIdx}`),
    relatedMaterialIds: matchTutorialMockMaterials(item.materialKeywords, materials, 2),
  }));
}
const tutorialMockEvidence = new Map<string, readonly string[]>(
  TUTORIAL_NAVI_MOCK_SUGGESTIONS.map(item => [item.theme, item.evidenceLabels]),
);

const dateFormat = new Intl.DateTimeFormat('ja-JP', {timeZone: 'Asia/Tokyo', dateStyle: 'medium'});
const basisLabels = {
  history: '学習履歴から',
  interest: '登録した関心から',
  popularity: 'ミライフ内の人気から',
};
const thinkingSteps = [
  {label: '記録を確認', message: 'あなたの学習履歴と関心を読み込んでいます…'},
  {label: 'テーマを探索', message: '公開教材とのつながりを探しています…'},
  {label: '一歩を整理', message: '身近なもので試せる最初の一歩をまとめています…'},
] as const;

function Results({data, suggestions, loginHref, from, layout, activeIndex, onFocusIndex, customEvidence, highlightFirstMaterial}: {
  data: NaviDataResponse;
  suggestions: Suggestion[];
  loginHref: string;
  from: MaterialSource;
  layout: 'page' | 'panel';
  activeIndex: number | null;
  onFocusIndex: (index: number | null) => void;
  customEvidence?: Map<string, readonly string[]> | null;
  highlightFirstMaterial?: boolean;
}) {
  if (!suggestions.length) return <div className="navi-stage-empty">
    <p>今回は提案できるテーマが見つかりませんでした。</p>
    <p className="navi-stage-hint">別の質問を選ぶか、教材を見たり興味を登録してからもう一度お試しください。</p>
  </div>;

  const materials = new Map(data.materials.map(item => [item.id, item]));
  const evidence = {
    history: new Map(data.history.map(item => [item.id, `${item.title}（${item.kind === 'complete' ? '受講完了' : '閲覧'}）`])),
    interest: new Map(data.interests.map(item => [item.id, item.label])),
    popularity: new Map(data.popularity.items.map(item => [
      item.materialId,
      `${materials.get(item.materialId)?.title}（${Math.round((item.ratio ?? 0) * 100)}%、${item.users}/${data.popularity.activeUsers}人、${dateFormat.format(data.popularity.start)}〜${dateFormat.format(data.popularity.end)}）`,
    ])),
  };
  const TitleTag = layout === 'page' ? 'h2' : 'h3';

  return <div className="navi-suggestions">
    <div className="navi-companion-banner" aria-hidden="true">
      <Image src="/images/plaza-navi-pet.webp" alt="" width={44} height={52} unoptimized />
      <p className="navi-companion-bubble">
        {suggestions.length}件のテーマが見つかりました！気になる「最初の一歩」から気軽に試してみてね。
      </p>
    </div>
    {suggestions.map((item, index) => <article
      key={item.theme}
      id={`navi-suggestion-${index}`}
      className={`navi-suggestion-card${activeIndex === index ? ' is-constellation-focus' : ''}`}
      style={{animationDelay: `${Math.min(index, 4) * 75}ms`}}
      onMouseEnter={() => onFocusIndex(index)}
      onMouseLeave={() => onFocusIndex(null)}
    >
      <div className="navi-suggestion-head">
        <span className={`navi-basis navi-basis-${item.basis}`}>{basisLabels[item.basis]}</span>
        <span className="navi-suggestion-index" aria-hidden="true">#{index + 1}</span>
      </div>
      <TitleTag className="navi-suggestion-title">{item.theme}</TitleTag>
      <p className="navi-suggestion-reason">{item.reason}</p>
      <div className="navi-first-step">
        <strong>
          <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M10 2.5 11.7 7l4.8.4-3.7 3.1 1.1 4.7L10 12.7l-3.9 2.5 1.1-4.7-3.7-3.1 4.8-.4L10 2.5Z" fill="currentColor"/></svg>
          <span>最初に試せること</span>
        </strong>
        <p>{item.firstStep}</p>
      </div>
      <details className="navi-evidence">
        <summary>提案の根拠を確認する</summary>
        <ul>
          {customEvidence?.has(item.theme)
            ? customEvidence.get(item.theme)!.map((label, eIdx) => <li key={eIdx}>{label}</li>)
            : item.evidenceIds.map(id => <li key={id}>{evidence[item.basis].get(id)}</li>)}
        </ul>
      </details>
      {item.relatedMaterialIds.length > 0 && <div className="navi-related-group">
        {item.relatedMaterialIds.map((id, matIndex) => {
          const material = materials.get(id);
          const isPrimaryTutorialMaterial = Boolean(highlightFirstMaterial && index === 0 && matIndex === 0);
          return material && <MaterialEntry
            key={id}
            material={material}
            loginHref={loginHref}
            from={from}
            autoOpen={isPrimaryTutorialMaterial}
            tutorialSpot={isPrimaryTutorialMaterial ? 'navi-birdwatch' : undefined}
          />;
        })}
      </div>}
    </article>)}
  </div>;
}

export function NaviContent({loginDestination = 'ai-navi', initialData = null, layout = 'panel'}: {
  loginDestination?: 'ai-navi' | 'plaza-navi';
  initialData?: NaviDataResponse | null;
  layout?: 'page' | 'panel';
}) {
  const loginHref = accountFlowHref('/login', loginDestination);
  const from = loginDestination === 'plaza-navi' ? 'plaza' : 'navi';
  const interestsHref = profileEditHref(loginDestination);
  const [data, setData] = useState<NaviDataResponse | null>(initialData);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'guest'>(initialData ? 'ready' : 'loading');
  const [reload, setReload] = useState(0);
  const [pending, setPending] = useState(false);
  const [thinkingStep, setThinkingStep] = useState(0);
  const [question, setQuestion] = useState<NaviQuestion>('discover');
  const tutorial = useOptionalTutorial();
  const tutorialMockMode = Boolean(tutorial?.isRunning);
  const isBirdwatchStep = Boolean(tutorial?.isRunning && tutorial.currentChapter.id === 'birdwatch');
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [usingTutorialMock, setUsingTutorialMock] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const generation = useRef<AbortController | null>(null);
  const mockTimer = useRef<number | null>(null);

  const autoBirdwatchSuggestions = useMemo(
    () => (isBirdwatchStep && !pending && !suggestions && data ? buildTutorialMockSuggestions(data.materials) : null),
    [isBirdwatchStep, pending, suggestions, data],
  );
  const visibleSuggestions = suggestions ?? autoBirdwatchSuggestions;
  const showTutorialEvidence = usingTutorialMock || Boolean(autoBirdwatchSuggestions);

  useEffect(() => {
    if (!isBirdwatchStep || !visibleSuggestions?.length) return;
    const rafId = window.requestAnimationFrame(() => {
      document.querySelector('[data-tutorial-spot="navi-birdwatch"]')?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [isBirdwatchStep, visibleSuggestions]);

  useEffect(() => {
    if (!pending) return;
    const t1 = window.setTimeout(() => setThinkingStep(1), tutorialMockMode ? 480 : 1000);
    const t2 = window.setTimeout(() => setThinkingStep(2), tutorialMockMode ? 960 : 2400);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [pending, tutorialMockMode]);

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
      if (mockTimer.current !== null) {
        window.clearTimeout(mockTimer.current);
        mockTimer.current = null;
      }
      window.removeEventListener('pageshow', restored);
      channel?.close();
    };
  }, [initialData, reload]);

  async function propose(selected: NaviQuestion) {
    if (tutorialMockMode) {
      if (mockTimer.current !== null || generation.current) return;
      setPending(true);
      setThinkingStep(0);
      setError('');
      setSuggestions(null);
      setUsingTutorialMock(true);
      mockTimer.current = window.setTimeout(() => {
        mockTimer.current = null;
        setSuggestions(buildTutorialMockSuggestions(data?.materials ?? []));
        setActiveIndex(null);
        setPending(false);
        setThinkingStep(0);
        melifeSound.playStamp();
        tutorial?.reportEvent('navi');
      }, 1450);
      return;
    }
    if (!data?.configured || generation.current || !hasNaviEvidence(selected, data)) return;
    setUsingTutorialMock(false);
    const controller = new AbortController();
    generation.current = controller;
    setPending(true);
    setThinkingStep(0);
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
      setActiveIndex(null);
      if (Array.isArray(result.suggestions) && result.suggestions.length > 0) {
        melifeSound.playStamp();
      }
    } catch {
      if (!controller.signal.aborted) setError('提案を取得できませんでした。もう一度お試しください。');
    } finally {
      if (generation.current === controller) {
        generation.current = null;
        setPending(false);
        setThinkingStep(0);
      }
    }
  }

  if (status === 'guest') return <div className={`navi-content navi-layout-${layout}`}>
    <div className="navi-card navi-state-card">
      <p>あなたの学習データを使うにはログインしてください。</p>
      <Link className="navi-action" href={loginHref}>ログインする</Link>
    </div>
  </div>;
  if (status === 'error') return <div className={`navi-content navi-layout-${layout}`}>
    <div className="navi-card navi-state-card">
      <p role="alert">学習データを読み込めませんでした。</p>
      <button className="navi-action" type="button" onClick={() => {
        setStatus('loading');
        setReload(value => value + 1);
      }}>再読み込み</button>
    </div>
  </div>;
  if (!data) return <div className={`navi-content navi-layout-${layout}`} role="status" aria-busy="true">
    <span className="sr-only">{error || '学習データを読み込み中…'}</span>
    <div className="navi-controls" aria-hidden="true">
      <div className="sk-card">
        <span className="sk-bone" style={{width: 128, height: 22}} />
        <span className="sk-bone" style={{width: '100%', height: 50}} />
        <span className="sk-bone" style={{width: '100%', height: 50}} />
        <span className="sk-bone" style={{width: '100%', height: 50}} />
        <span className="sk-bone is-accent" style={{width: '100%', height: 46, marginTop: 4}} />
      </div>
      <div className="sk-card" style={{padding: '14px 18px'}}>
        <div className="sk-row-between">
          <span className="sk-bone" style={{width: 150, height: 16}} />
          <span className="sk-bone is-pill" style={{width: 112, height: 16}} />
        </div>
      </div>
    </div>
    <div className="navi-stage" aria-hidden="true">
      <div className="sk-card" style={{minHeight: layout === 'panel' ? 136 : 196, justifyContent: 'center', alignItems: 'center'}}>
        <span className="sk-bone is-circle" style={{width: 56, height: 56}} />
        <span className="sk-bone is-pill" style={{width: 184, height: 14}} />
      </div>
      <div className="sk-card">
        <span className="sk-bone" style={{width: 210, height: 22}} />
        <span className="sk-bone" style={{width: '94%', height: 14}} />
        <span className="sk-bone" style={{width: '76%', height: 14}} />
      </div>
    </div>
  </div>;

  const hasEvidence = hasNaviEvidence('discover', data);
  const canSubmit = tutorialMockMode || (data.configured && hasEvidence);
  const selected = (tutorialMockMode || hasNaviEvidence(question, data)) ? question : 'discover';
  const DataHeading = layout === 'page' ? 'h2' : 'h3';
  const controls = <div className="navi-controls">
    <section className="navi-card" aria-label="質問を選ぶ">
      {tutorialMockMode && (
        <p className="tutorial-navi-banner">
          <span className="tutorial-navi-banner-tag">体験ガイド</span>
          <span>はるさんのストーリー連動モード（押すとサンプル提案が届きます）</span>
        </p>
      )}
      {layout === 'page' && <div className="navi-section-heading">
        <span className="navi-section-number" aria-hidden="true">01</span>
        <div>
          <h2>質問を選ぶ</h2>
          <p>いま知りたい切り口をひとつ選んでください。</p>
        </div>
      </div>}
      {!data.interests.length && <p className="navi-interest-callout">
        興味のあるテーマを登録すると、提案の精度が上がります。
        <Link href={interestsHref}>興味を登録する →</Link>
      </p>}
      <fieldset className="navi-questions" disabled={pending}>
        <legend className={layout === 'page' ? 'sr-only' : undefined}>どんなことを聞きたいですか？</legend>
        {naviQuestionIds.map(id => {
          const available = tutorialMockMode ? (id === 'discover' || hasNaviEvidence(id, data)) : hasNaviEvidence(id, data);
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
      <div className="navi-submit-box">
        {canSubmit ? <>
          <p id="navi-send-description" className="navi-consent-note">
            {tutorialMockMode
              ? '体験ガイド中：はるさんの興味（自然・旅行・DIY）と学びに合わせたストーリー提案を表示します。'
              : `実行すると、選んだ質問に必要なデータと公開教材を${data.provider === 'gemini' ? 'Google Gemini' : 'OpenAI'}へ送ります。`}
          </p>
          <button
            className="navi-action"
            type="button"
            data-tutorial-spot="navi-submit"
            onClick={() => propose(selected)}
            disabled={pending}
            aria-describedby="navi-send-description"
          >
            <span>{pending ? '提案を考えています…' : '同意してナビに聞く'}</span>
            <span aria-hidden="true">→</span>
          </button>
        </> : <p className="navi-consent-note">{data.configured ? '学習履歴や関心が登録されると、テーマを提案できます。' : 'AI提案は現在準備中です。'}</p>}
      </div>
      {error && <p className="navi-error" role="alert">{error}</p>}
    </section>

    <details className="navi-data">
      <summary>
        <span>提案に使うデータを確認</span>
        <span className="navi-data-counts">履歴 {data.history.length}件 · 関心 {data.interests.length}件</span>
      </summary>
      <div className="navi-data-body">
        <DataHeading>学習履歴</DataHeading>
        {data.history.length ? <ul className="navi-history-list">{data.history.map(item => <li key={item.id}>
          <span className={`navi-kind-pill navi-kind-${item.kind}`}>{item.kind === 'complete' ? '受講完了' : '閲覧'}</span>
          <span>{item.title}</span>
          <time>{dateFormat.format(new Date(item.at))}</time>
        </li>)}</ul> : <p className="navi-muted">参照できる学習履歴はありません。</p>}
        <DataHeading>登録した関心</DataHeading>
        {data.interests.length > 0 ? <div className="navi-chips">
          {data.interests.map(item => <span key={item.id}>{item.label}</span>)}
        </div> : <p className="navi-muted">登録した関心はありません。</p>}
        <p className="navi-edit-link"><Link href={interestsHref}>{data.interests.length > 0 ? '興味を編集する →' : '興味を登録する →'}</Link></p>
      </div>
    </details>
  </div>;

  const handleSelectConstellation = (index: number) => {
    setActiveIndex(index);
    melifeSound.playTap();
    document.getElementById(`navi-suggestion-${index}`)?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
  };

  const stage = <div className="navi-stage">
    <p className="sr-only" role="status" aria-live="polite">
      {pending ? 'テーマを考えています…' : visibleSuggestions ? `${visibleSuggestions.length}件のテーマ提案が届きました。` : ''}
    </p>
    <ThoughtConstellation
      historyCount={data.history.length}
      interestCount={data.interests.length}
      materialCount={data.materials.length}
      pending={pending}
      thinkingStep={thinkingStep}
      suggestions={visibleSuggestions}
      activeIndex={activeIndex}
      onSelectSuggestion={handleSelectConstellation}
      compact={layout === 'panel'}
    />
    {pending && <>
      <div className="navi-card navi-loading-card">
        <div className="navi-loading-mascot" aria-hidden="true">
          <Image src="/images/plaza-navi-pet.webp" alt="" width={60} height={70} unoptimized />
        </div>
        <div className="navi-loading-body">
          <div className="navi-loading-head">
            <span className="sk-bone is-circle is-accent" style={{width: 14, height: 14}} aria-hidden="true" />
            <strong>テーマを考えています…</strong>
          </div>
          <p className="navi-loading-step-text">{thinkingSteps[thinkingStep].message}</p>
          <ol className="navi-thinking-steps" aria-hidden="true">
            {thinkingSteps.map((step, index) => (
              <li key={step.label} className={index < thinkingStep ? 'is-done' : index === thinkingStep ? 'is-current' : ''}>
                <span>{index < thinkingStep ? '✓' : index + 1}</span>
                {step.label}
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className="sk-navi-thinking-cards" aria-hidden="true">
        {[0, 1].map(idx => (
          <div key={idx} className="sk-card">
            <div className="sk-row-between">
              <span className="sk-bone is-pill is-accent" style={{width: 108, height: 22}} />
              <span className="sk-bone is-pill" style={{width: 28, height: 18}} />
            </div>
            <span className="sk-bone" style={{width: idx === 0 ? '72%' : '64%', height: 24}} />
            <span className="sk-bone" style={{width: '96%', height: 14}} />
            <span className="sk-bone" style={{width: '82%', height: 14}} />
            <div className="sk-card" style={{padding: '12px 14px', boxShadow: 'none'}}>
              <span className="sk-bone is-pill" style={{width: 118, height: 14}} />
              <span className="sk-bone" style={{width: '90%', height: 14}} />
            </div>
          </div>
        ))}
      </div>
    </>}
    {!pending && visibleSuggestions && <Results
      data={data}
      suggestions={visibleSuggestions}
      loginHref={loginHref}
      from={from}
      layout={layout}
      activeIndex={activeIndex}
      onFocusIndex={setActiveIndex}
      customEvidence={showTutorialEvidence ? tutorialMockEvidence : null}
      highlightFirstMaterial={tutorialMockMode && showTutorialEvidence}
    />}
    {!pending && !visibleSuggestions && layout === 'page' && <section className="navi-card navi-placeholder-card" aria-label="提案の見方">
      <div className="navi-section-heading">
        <span className="navi-section-number navi-number-pink" aria-hidden="true">02</span>
        <div>
          <h2>ナビからの提案がここに届きます</h2>
          <p>{data.configured ? '左側の質問を選んで「同意してナビに聞く」を押してください。' : 'AI提案の準備が完了すると、ここにテーマ提案が届きます。公開教材は下のメニューから確認できます。'}</p>
        </div>
      </div>
      <div className="navi-summary-strip">
        <div><span>学習履歴</span><strong>{data.history.length}件</strong></div>
        <div><span>登録した関心</span><strong>{data.interests.length}件</strong></div>
        <div><span>参照できる公開教材</span><strong>{data.materials.length}件</strong></div>
      </div>
      <ul className="navi-guide-list">
        <li><strong>なぜおすすめか</strong>が、あなたの記録・関心・人気データの根拠つきで分かります。</li>
        <li><strong>最初に試せること</strong>を小さな一歩として提案します。</li>
        <li>関連する<strong>公開教材</strong>があれば、そのまま詳細を確認して学習を始められます。</li>
      </ul>
    </section>}
    {data.materials.length > 0 && <details className="navi-data navi-catalog">
      <summary>
        <span>公開教材を見る</span>
        <span className="navi-data-counts">{data.materials.length}件</span>
      </summary>
      <div className="navi-data-body navi-catalog-list">
        {data.materials.map(item => <MaterialEntry key={item.id} material={item} loginHref={loginHref} from={from} />)}
      </div>
    </details>}
  </div>;

  return <div className={`navi-content navi-layout-${layout}`}>
    {controls}
    {stage}
  </div>;
}
