'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { accountFlowHref } from '../../shared/account-navigation';
import type { ConversationView, InstructorProvider, PublicLesson, PublicQuestion, QuizResult } from '../../shared/ai-instructor';
import type { MaterialSource } from '../../shared/materials';
import { CelebrationBurst } from '../components/cinematic/CelebrationBurst';
import { melifeSound } from '../components/cinematic/MelifeSound';

type Progress = {sectionId: string | null; results: Record<string, QuizResult>};
type StudyQuestion = PublicQuestion & {sectionId: string};
type StudyResponse = {conversation?: ConversationView; result?: QuizResult};
type StudyError = {message: string; status?: number; code?: string};

export function MaterialStudy({lesson, questions, initialProgress, progressLoaded = true, requestedSection, provider, from, children}: {
  lesson: PublicLesson;
  questions: StudyQuestion[];
  initialProgress: Progress;
  progressLoaded?: boolean;
  requestedSection?: string;
  provider: InstructorProvider | null;
  from?: MaterialSource;
  children: ReactNode;
}) {
  const initialSection = lesson.sections.find(item => item.id === requestedSection)?.id ??
    initialProgress.sectionId ?? lesson.sections[0].id;
  const [sectionId, setSectionId] = useState(initialSection);
  const [panelOpen, setPanelOpen] = useState(false);
  const [consent, setConsent] = useState(false);
  const [question, setQuestion] = useState('');
  const [conversation, setConversation] = useState<ConversationView>();
  const [results, setResults] = useState(initialProgress.results);
  const [choices, setChoices] = useState<Record<string, number>>({});
  const [questionBusy, setQuestionBusy] = useState(false);
  const [quizBusy, setQuizBusy] = useState<string>();
  const [questionError, setQuestionError] = useState<StudyError>();
  const [progressError, setProgressError] = useState<StudyError>();
  const [positionSaved, setPositionSaved] = useState(false);
  const [celebrateTick, setCelebrateTick] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const panelTrigger = useRef<HTMLButtonElement | null>(null);
  const asking = useRef(false);
  const savingQuiz = useRef(false);
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const activeSection = lesson.sections.find(item => item.id === sectionId) ?? lesson.sections[0];
  const providerName = provider === 'gemini' ? 'Google Gemini' : 'OpenAI';
  const loginHref = accountFlowHref('/login', 'material-detail', undefined, {id: lesson.id, section: sectionId, from});

  const request = useCallback(async (payload: object): Promise<StudyResponse> => {
    let response: Response;
    try {
      response = await fetch(`/api/materials/${encodeURIComponent(lesson.id)}/study`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({version: lesson.version, ...payload}),
      });
    } catch {
      const error: StudyError = {message: '通信状態を確認して、もう一度お試しください。'};
      throw error;
    }
    let data: (StudyResponse & {error?: {message?: string; code?: string}}) | null = null;
    try {
      data = await response.json();
    } catch {
      const error: StudyError = {message: '学習データを処理できませんでした。', status: response.status};
      throw error;
    }
    if (!response.ok || !data) {
      const error: StudyError = {
        message: data?.error?.message ?? '学習データを処理できませんでした。',
        status: response.status,
        code: data?.error?.code,
      };
      throw error;
    }
    return data;
  }, [lesson.id, lesson.version]);

  const persistedSection = useRef<string | null>(initialProgress.sectionId);
  const savePosition = useCallback((id: string) => {
    const pending = writes.current.then(() => request({action: 'section', sectionId: id}));
    const tracking = pending.catch(() => {});
    writes.current = tracking;
    return pending.then(() => {
      if (writes.current === tracking) {
        persistedSection.current = id;
        setProgressError(undefined);
        setPositionSaved(true);
      }
    }, (error: StudyError) => {
      if (writes.current === tracking) setProgressError(error);
    });
  }, [request]);

  useEffect(() => {
    if (requestedSection === initialSection) document.getElementById(`study-${initialSection}`)?.scrollIntoView();
    if (progressLoaded && persistedSection.current !== initialSection) void savePosition(initialSection);
  }, [initialSection, progressLoaded, requestedSection, savePosition]);

  useEffect(() => {
    if (!panelOpen) return;
    heading.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPanelOpen(false);
        panelTrigger.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [panelOpen]);

  function selectSection(id: string, focus: boolean) {
    setSectionId(id);
    if (persistedSection.current !== id) {
      setPositionSaved(false);
      void savePosition(id);
    }
    if (focus) {
      const target = document.getElementById(`study-${id}`);
      target?.focus({preventScroll: true});
      target?.scrollIntoView({block: 'start'});
    }
  }

  function openPanel(id: string, trigger: HTMLButtonElement) {
    selectSection(id, false);
    panelTrigger.current = trigger;
    if (panelOpen) heading.current?.focus();
    setPanelOpen(true);
  }

  async function ask(mode: 'question' | 'simple' | 'example') {
    if (!provider || !consent || asking.current) return;
    asking.current = true;
    setQuestionBusy(true);
    setQuestionError(undefined);
    try {
      const data = await request({
        action: 'question', sectionId, mode, question: mode === 'question' ? question.trim() : '',
        conversationId: conversation?.conversationId ?? null, sequence: conversation?.sequence ?? 0, consent: provider,
      });
      setConversation(data.conversation);
      if (mode === 'question') setQuestion('');
      melifeSound.playStamp();
    } catch (error) {
      const problem = error as StudyError;
      if (problem.status === 410 || ((problem.status === 404 || problem.status === 409) && conversation)) {
        setConversation(undefined);
        setQuestionError({message: problem.status === 409
          ? '会話の状態が更新されました。もう一度質問してください。'
          : '会話が終了しました。もう一度質問してください。'});
      } else {
        setQuestionError(problem);
      }
    } finally {
      asking.current = false;
      setQuestionBusy(false);
    }
  }

  async function answer(event: FormEvent<HTMLFormElement>, item: StudyQuestion) {
    event.preventDefault();
    const choice = choices[item.id];
    if (savingQuiz.current || choice === undefined) return;
    savingQuiz.current = true;
    setQuizBusy(item.id);
    setProgressError(undefined);
    setSectionId(item.sectionId);
    setPositionSaved(false);
    const pending = writes.current.then(() => request({action: 'answer', sectionId: item.sectionId, questionId: item.id, choice}));
    const tracking = pending.catch(() => {});
    writes.current = tracking;
    try {
      const {result} = await pending;
      if (result) {
        setResults(previous => ({...previous, [item.id]: result}));
        if (result.correct) setCelebrateTick(tick => tick + 1);
      }
      if (writes.current === tracking) {
        persistedSection.current = item.sectionId;
        setPositionSaved(true);
      }
    } catch (error) {
      setProgressError(error as StudyError);
    } finally {
      savingQuiz.current = false;
      setQuizBusy(undefined);
    }
  }

  const questionLength = [...question.trim()].length;
  const askDisabled = !consent || questionBusy || conversation?.remaining === 0;
  const correctCount = questions.filter(item => results[item.id]?.correct).length;
  const allCleared = questions.length > 0 && correctCount === questions.length;
  const progressRatio = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
  return <div className={panelOpen ? 'material-study material-study-open' : 'material-study'}>
    <CelebrationBurst trigger={celebrateTick} />
    <div className="material-study-reading">
      {children}
      {questions.length > 0 && <div className={`material-study-progress-banner${allCleared ? ' is-complete' : ''}`}>
        <div className="material-study-progress-copy">
          <span className="material-study-progress-kicker">{allCleared ? '完了' : '学習チェック'}</span>
          <strong>{allCleared ? 'すべての確認問題をクリアしました' : `確認チェック ${correctCount} / ${questions.length}`}</strong>
        </div>
        <div className="material-study-progress-track" aria-hidden="true">
          <span style={{width: `${progressRatio}%`}} />
        </div>
      </div>}
      <nav className="material-study-sections" aria-label="教材の目次">
        {lesson.sections.map(section => <button key={section.id} type="button" aria-current={section.id === sectionId ? 'location' : undefined}
          onClick={() => selectSection(section.id, true)}>{section.title}</button>)}
      </nav>
      {progressError && <p className="materials-alert" role="alert">{progressError.message} {progressError.status === 401
        ? <Link href={loginHref}>ログイン</Link>
        : <button type="button" onClick={() => void savePosition(sectionId)}>学習位置を保存し直す</button>}</p>}
      <p className="material-study-status" role="status">{positionSaved ? '学習位置を保存しました。' : ''}</p>
      {lesson.sections.map(section => <section key={section.id} className="material-study-section" aria-labelledby={`study-${section.id}`}>
        <h2 id={`study-${section.id}`} tabIndex={-1}>{section.title}</h2>
        <p>{section.body}</p>
        <button type="button" aria-controls="material-study-tutor" aria-expanded={panelOpen && section.id === sectionId}
          onClick={event => openPanel(section.id, event.currentTarget)}>この節について聞く</button>
        {questions.filter(item => item.sectionId === section.id).map(item => {
          const result = results[item.id];
          return <form key={item.id} className="material-study-quiz" onSubmit={event => void answer(event, item)}>
            <fieldset disabled={Boolean(result) || Boolean(quizBusy)}>
              <legend>{item.prompt}</legend>
              {item.choices.map((choice, index) => <label key={index}>
                <input type="radio" name={item.id} checked={choices[item.id] === index}
                  onChange={() => setChoices(previous => ({...previous, [item.id]: index}))}/>{choice}
              </label>)}
              {!result && <button type="submit" disabled={choices[item.id] === undefined}>{quizBusy === item.id ? '保存中…' : '回答する'}</button>}
            </fieldset>
            {result && <div className={`material-study-feedback ${result.correct ? 'material-study-feedback-correct' : 'material-study-feedback-review'}`} role="status">
              <p><strong>{result.correct ? '正解です' : '教材をもう一度見てみましょう'}</strong></p>
              <p>{result.explanation}</p>
              <button type="button" onClick={() => selectSection(result.sectionId, true)}>根拠を見る</button>
            </div>}
          </form>;
        })}
      </section>)}
    </div>
    <aside className="material-study-tutor" id="material-study-tutor" aria-labelledby="material-study-tutor-title" hidden={!panelOpen}>
      <div className="material-study-tutor-header">
        <h2 id="material-study-tutor-title" tabIndex={-1} ref={heading}>AI講師（サンプル）</h2>
        <button type="button" onClick={() => {setPanelOpen(false); panelTrigger.current?.focus();}}>閉じる</button>
      </div>
      <p>質問の対象 {activeSection.title}</p>
      {!provider ? <p>AI講師への接続を準備しています。教材と確認問題は利用できます。</p> : <>
        <label className="material-study-consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)}/>
          教材本文と質問、直近の会話を{providerName}に送ることを確認しました。質問に個人情報を含めないでください。
        </label>
        {conversation && <p className="material-study-status" role="status">
          {conversation.remaining === 0
            ? 'このログインでの質問上限に達しました。'
            : `このログインで質問できる回数：残り${conversation.remaining}回（1分3回まで）`}
        </p>}
        <div role="log" aria-label="AI講師との会話" className="material-study-log">
          {conversation?.messages.map((message, index) => <div key={index}>
            <strong>{message.role === 'user' ? 'あなた' : 'AI講師'}</strong><p>{message.content}</p>
            {message.sectionIds?.map(id => <button type="button" key={id} onClick={() => selectSection(id, true)}>
              根拠を見る<span className="material-study-reference"> {lesson.sections.find(section => section.id === id)?.title}</span>
            </button>)}
          </div>)}
        </div>
        {questionError && <p className="materials-alert" role="alert">{questionError.message} {questionError.status === 401 && <Link href={loginHref}>ログイン</Link>}</p>}
        <div className="material-study-actions">
          <button type="button" disabled={askDisabled} onClick={() => void ask('simple')}>やさしく説明</button>
          <button type="button" disabled={askDisabled} onClick={() => void ask('example')}>具体例</button>
        </div>
        <form onSubmit={event => {event.preventDefault(); if (!askDisabled && questionLength > 0 && questionLength <= 1000) void ask('question');}}>
          <label htmlFor="material-study-input">AI講師への質問</label>
          <textarea id="material-study-input" rows={3} value={question} onChange={event => setQuestion(event.target.value)}/>
          <button type="submit" disabled={askDisabled || questionLength === 0 || questionLength > 1000}>質問する</button>
          <p role="status" className="material-study-status">{questionBusy ? '回答を待っています…' : `${questionLength} / 1,000文字`}</p>
        </form>
      </>}
    </aside>
  </div>;
}
