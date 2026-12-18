'use client';

import {useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent} from 'react';
import {usePathname} from 'next/navigation';
import {TUTORIAL_CHAPTERS, TUTORIAL_PERSONA} from '../../../shared/tutorial-story';
import {useTutorial} from './TutorialProvider';

type DockPosition = {x: number; y: number};
type DockPositions = {default?: DockPosition; plaza?: DockPosition};
const POS_STORAGE_KEY = 'melife_tutorial_pos_v1';

function clampPosition(x: number, y: number, width: number, height: number): DockPosition {
  if (typeof window === 'undefined') return {x, y};
  const margin = 8;
  const maxX = Math.max(margin, window.innerWidth - width - margin);
  const maxY = Math.max(margin, window.innerHeight - height - margin);
  return {
    x: Math.round(Math.min(maxX, Math.max(margin, x))),
    y: Math.round(Math.min(maxY, Math.max(margin, y))),
  };
}

function loadSavedPositions(): DockPositions {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const result: DockPositions = {};
    for (const key of ['default', 'plaza'] as const) {
      const entry = parsed[key] as Record<string, unknown> | undefined;
      if (entry && typeof entry.x === 'number' && Number.isFinite(entry.x) && typeof entry.y === 'number' && Number.isFinite(entry.y)) {
        result[key] = {x: entry.x, y: entry.y};
      }
    }
    return result;
  } catch {
    return {};
  }
}

function savePositions(next: DockPositions) {
  if (typeof window === 'undefined') return;
  try {
    if (!next.default && !next.plaza) {
      window.sessionStorage.removeItem(POS_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(POS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    /* ignore storage errors */
  }
}

function CompassIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

function MinimizeIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14" />
    </svg>
  );
}

function GripIcon() {
  return (
    <svg width="12" height="14" viewBox="0 0 12 16" fill="currentColor" aria-hidden="true">
      <circle cx="3.5" cy="3.5" r="1.25" />
      <circle cx="8.5" cy="3.5" r="1.25" />
      <circle cx="3.5" cy="8" r="1.25" />
      <circle cx="8.5" cy="8" r="1.25" />
      <circle cx="3.5" cy="12.5" r="1.25" />
      <circle cx="8.5" cy="12.5" r="1.25" />
    </svg>
  );
}

function ResetPositionIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

export function TutorialGuide() {
  const {
    state,
    currentChapter,
    currentStepCompleted,
    onTargetRoute,
    demoLoginAvailable,
    demoLoginBusy,
    demoLoginError,
    startWithDemoLogin,
    startCurrentAccount,
    goToStep,
    nextStep,
    prevStep,
    toggleMinimized,
    restartTutorial,
    exitTutorial,
  } = useTutorial();

  const pathname = usePathname();
  const isPlaza = pathname === '/plaza' || (pathname?.startsWith('/plaza/') ?? false);
  const scope = isPlaza ? 'plaza' : 'default';
  const cardRef = useRef<HTMLElement | null>(null);
  const [positions, setPositions] = useState<DockPositions>(() => loadSavedPositions());
  const [isDragging, setIsDragging] = useState(false);
  const dragSessionRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startLeft: number;
    startTop: number;
    width: number;
    height: number;
    moved: boolean;
  } | null>(null);
  const suppressMiniClickRef = useRef(false);

  const activePos = positions[scope];

  const updateScopePosition = useCallback((nextPos: DockPosition | undefined) => {
    setPositions(prev => {
      const next: DockPositions = {...prev};
      if (nextPos) next[scope] = nextPos;
      else delete next[scope];
      savePositions(next);
      return next;
    });
  }, [scope]);

  const handleExit = () => {
    exitTutorial();
    if (isPlaza) window.dispatchEvent(new Event('melife:focus-plaza-canvas'));
  };
  const handleToggleMinimized = () => {
    if (activePos && typeof window !== 'undefined') {
      // Ensure expanded card stays inside viewport when un-minimizing.
      const estW = isPlaza ? 304 : 332;
      const estH = 260;
      const clamped = clampPosition(activePos.x, activePos.y, estW, estH);
      if (clamped.x !== activePos.x || clamped.y !== activePos.y) {
        updateScopePosition(clamped);
      }
    }
    toggleMinimized();
    if (isPlaza) window.dispatchEvent(new Event('melife:focus-plaza-canvas'));
  };

  useEffect(() => {
    return () => {
      delete document.documentElement.dataset.tutorialDragging;
    };
  }, []);

  useEffect(() => {
    function onResize() {
      const el = cardRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setPositions(prev => {
        const cur = prev[scope];
        if (!cur) return prev;
        const clamped = clampPosition(cur.x, cur.y, rect.width, rect.height);
        if (clamped.x === cur.x && clamped.y === cur.y) return prev;
        const next = {...prev, [scope]: clamped};
        savePositions(next);
        return next;
      });
    }
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, [scope]);

  const handleDragPointerDown = (event: ReactPointerEvent<HTMLElement>, allowFromButton = false) => {
    if (event.button !== 0) return;
    if (!allowFromButton && (event.target as HTMLElement).closest('button, a, input, textarea, select')) {
      return;
    }
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const session = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
    };
    dragSessionRef.current = session;
    document.documentElement.dataset.tutorialDragging = '1';

    const onMove = (moveEvent: PointerEvent) => {
      if (dragSessionRef.current !== session || moveEvent.pointerId !== session.pointerId) return;
      const dx = moveEvent.clientX - session.startClientX;
      const dy = moveEvent.clientY - session.startClientY;
      if (!session.moved) {
        if (Math.hypot(dx, dy) < 4) return;
        session.moved = true;
        setIsDragging(true);
      }
      const nextPos = clampPosition(session.startLeft + dx, session.startTop + dy, session.width, session.height);
      updateScopePosition(nextPos);
    };

    const onEnd = (endEvent: PointerEvent) => {
      if (dragSessionRef.current !== session || endEvent.pointerId !== session.pointerId) return;
      dragSessionRef.current = null;
      delete document.documentElement.dataset.tutorialDragging;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      if (session.moved) {
        suppressMiniClickRef.current = true;
        setIsDragging(false);
        if (isPlaza) window.dispatchEvent(new Event('melife:focus-plaza-canvas'));
        window.setTimeout(() => {
          suppressMiniClickRef.current = false;
        }, 0);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  useEffect(() => {
    if (state.phase !== 'intro' && state.phase !== 'completed') return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        exitTutorial();
        if (isPlaza) window.dispatchEvent(new Event('melife:focus-plaza-canvas'));
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.phase, exitTutorial, isPlaza]);

  if (state.phase === 'idle') return null;

  if (state.phase === 'intro') {
    return (
      <div
        className="tutorial-scrim"
        onClick={event => {
          if (event.target === event.currentTarget) handleExit();
        }}
      >
        <div
          className="tutorial-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tutorial-intro-title"
        >
          <header className="tutorial-modal-head">
            <div className="tutorial-modal-eyebrow-wrap">
              <span className="tutorial-pill">STORY TUTORIAL</span>
              <span className="tutorial-kicker">体験ガイド（全{TUTORIAL_CHAPTERS.length}ステップ）</span>
            </div>
            <button type="button" className="tutorial-icon-btn" onClick={handleExit} aria-label="閉じる">
              <CloseIcon />
            </button>
          </header>

          <div className="tutorial-modal-body">
            <div className="tutorial-intro-hero">
              <h2 id="tutorial-intro-title">{TUTORIAL_PERSONA.name}の物語でミライフを体験しよう</h2>
              <p className="tutorial-subtitle">{TUTORIAL_PERSONA.subtitle}</p>
            </div>

            <div className="tutorial-story-box">
              {TUTORIAL_PERSONA.introLines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>

            <section className="tutorial-persona-card" aria-label="はるさんのプロフィール">
              <div className="tutorial-persona-row">
                <span className="tutorial-persona-label">興味のあること</span>
                <div className="tutorial-chips">
                  {TUTORIAL_PERSONA.interests.map(tag => (
                    <span key={tag} className="tutorial-chip tutorial-chip-interest">{tag}</span>
                  ))}
                </div>
              </div>
              <div className="tutorial-persona-row">
                <span className="tutorial-persona-label">学びたいこと</span>
                <div className="tutorial-chips">
                  {TUTORIAL_PERSONA.wantsToLearn.map(tag => (
                    <span key={tag} className="tutorial-chip tutorial-chip-learn">{tag}</span>
                  ))}
                </div>
              </div>
              <div className="tutorial-persona-row">
                <span className="tutorial-persona-label">教えられること</span>
                <div className="tutorial-chips">
                  {TUTORIAL_PERSONA.teaches.map(tag => (
                    <span key={tag} className="tutorial-chip tutorial-chip-teach">{tag}</span>
                  ))}
                </div>
              </div>
            </section>

            <ol className="tutorial-roadmap" aria-label="体験の流れ">
              {TUTORIAL_CHAPTERS.map((ch, idx) => (
                <li key={ch.id}>
                  <span className="tutorial-roadmap-num">{idx + 1}</span>
                  <span>{ch.title}</span>
                </li>
              ))}
            </ol>

            {demoLoginError && (
              <p className="tutorial-error" role="alert">{demoLoginError}</p>
            )}

            <div className="tutorial-modal-actions">
              {demoLoginAvailable !== false && (
                <button
                  type="button"
                  className="tutorial-btn tutorial-btn-primary"
                  disabled={demoLoginBusy}
                  onClick={() => void startWithDemoLogin()}
                >
                  <span>{demoLoginBusy ? 'はるさんでログイン中…' : 'はるさんで体験をはじめる'}</span>
                  <ArrowRightIcon />
                </button>
              )}
              <button
                type="button"
                className={`tutorial-btn ${demoLoginAvailable === false ? 'tutorial-btn-primary' : 'tutorial-btn-secondary'}`}
                disabled={demoLoginBusy}
                onClick={startCurrentAccount}
              >
                <span>今のアカウントのまま始める</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (state.phase === 'completed') {
    return (
      <div
        className="tutorial-scrim"
        onClick={event => {
          if (event.target === event.currentTarget) handleExit();
        }}
      >
        <div
          className="tutorial-modal tutorial-modal-finale"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tutorial-finale-title"
        >
          <header className="tutorial-modal-head">
            <div className="tutorial-modal-eyebrow-wrap">
              <span className="tutorial-pill is-complete">COMPLETE</span>
              <span className="tutorial-kicker">体験ガイド完了</span>
            </div>
            <button type="button" className="tutorial-icon-btn" onClick={handleExit} aria-label="閉じる">
              <CloseIcon />
            </button>
          </header>

          <div className="tutorial-modal-body">
            <div className="tutorial-intro-hero">
              <h2 id="tutorial-finale-title">はるさんの新しい毎日が始まりました</h2>
              <p className="tutorial-subtitle">学ぶ → 教える → AI未来ナビで野鳥観察へ → 3D広場の仲間づくりまで一通り体験できました</p>
            </div>

            <div className="tutorial-story-box is-finale">
              {TUTORIAL_PERSONA.finaleLines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>

            <ul className="tutorial-finale-checks" aria-label="体験したステップ">
              {TUTORIAL_CHAPTERS.map(ch => (
                <li key={ch.id}>
                  <span className="tutorial-check-badge"><CheckIcon /></span>
                  <span>{ch.title}</span>
                </li>
              ))}
            </ul>

            <div className="tutorial-modal-actions">
              <button
                type="button"
                className="tutorial-btn tutorial-btn-primary"
                onClick={handleExit}
              >
                <span>このまま自由に探索する</span>
                <ArrowRightIcon />
              </button>
              <button
                type="button"
                className="tutorial-btn tutorial-btn-secondary"
                onClick={restartTutorial}
              >
                最初からやり直す
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Running phase: compact floating guide card (freely draggable)
  const dockClass = `${isPlaza ? ' is-plaza' : ''}${isDragging ? ' is-dragging' : ''}`;
  const customPosStyle: CSSProperties | undefined = activePos
    ? {left: `${activePos.x}px`, top: `${activePos.y}px`, right: 'auto', bottom: 'auto'}
    : undefined;

  if (state.minimized) {
    return (
      <aside
        ref={cardRef}
        className={`tutorial-mini-pill${dockClass}`}
        style={customPosStyle}
        aria-label="体験ガイド（折りたたみ中・ドラッグで移動可能）"
        onPointerDown={e => handleDragPointerDown(e, true)}
      >
        <button
          type="button"
          className="tutorial-mini-btn"
          title="クリックで開く・ドラッグで移動"
          onClick={() => {
            if (suppressMiniClickRef.current) return;
            handleToggleMinimized();
          }}
        >
          <span className="tutorial-grip" aria-hidden="true"><GripIcon /></span>
          <CompassIcon />
          <span className="tutorial-mini-step">{state.stepIndex + 1}/{TUTORIAL_CHAPTERS.length}</span>
          <span className="tutorial-mini-title">{currentChapter.title}</span>
          {currentStepCompleted && <span className="tutorial-mini-done">達成</span>}
        </button>
      </aside>
    );
  }

  return (
    <aside
      ref={cardRef}
      className={`tutorial-card${dockClass}${currentStepCompleted ? ' is-done' : ''}`}
      style={customPosStyle}
      aria-label="チュートリアル体験ガイド（ドラッグで移動可能）"
      onPointerDown={e => handleDragPointerDown(e, false)}
    >
      <div className="tutorial-card-head" title="ドラッグして好きな位置へ移動できます">
        <div className="tutorial-card-badge-row">
          <span className="tutorial-grip" aria-hidden="true"><GripIcon /></span>
          <span className="tutorial-step-tag">
            <CompassIcon />
            <span>{currentChapter.chapterLabel} / {TUTORIAL_CHAPTERS.length}</span>
          </span>
          {currentStepCompleted && (
            <span className="tutorial-done-tag">
              <CheckIcon />
              <span>達成</span>
            </span>
          )}
        </div>
        <div className="tutorial-card-win-actions">
          {activePos && (
            <button
              type="button"
              className="tutorial-icon-btn"
              onClick={() => updateScopePosition(undefined)}
              aria-label="ガイドを元の位置に戻す"
              title="元の位置に戻す"
            >
              <ResetPositionIcon />
            </button>
          )}
          <button
            type="button"
            className="tutorial-icon-btn"
            onClick={handleToggleMinimized}
            aria-label="ガイドを小さく折りたたむ"
            title="折りたたむ"
          >
            <MinimizeIcon />
          </button>
          <button
            type="button"
            className="tutorial-icon-btn"
            onClick={handleExit}
            aria-label="体験ガイドを終了する"
            title="ガイドを終了"
          >
            <CloseIcon />
          </button>
        </div>
      </div>

      <div className="tutorial-dots" role="tablist" aria-label="ステップ一覧">
        {TUTORIAL_CHAPTERS.map((ch, idx) => {
          const isCurrent = idx === state.stepIndex;
          const isDone = state.completedSteps.includes(ch.id);
          return (
            <button
              key={ch.id}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              className={`tutorial-dot${isCurrent ? ' is-current' : ''}${isDone ? ' is-done' : ''}`}
              title={`${idx + 1}. ${ch.title}`}
              aria-label={`ステップ${idx + 1}: ${ch.title}`}
              onClick={() => goToStep(idx)}
            />
          );
        })}
      </div>

      <div className="tutorial-card-body">
        <h2 className="tutorial-card-title">{currentChapter.title}</h2>
        {!currentStepCompleted && (
          <p className="tutorial-card-story">{currentChapter.story}</p>
        )}
        <div className={`tutorial-card-hint${currentStepCompleted ? ' is-done' : ''}`}>
          {currentStepCompleted ? currentChapter.completedHint : currentChapter.actionHint}
        </div>
      </div>

      <div className="tutorial-card-foot">
        {state.stepIndex > 0 && (
          <button
            type="button"
            className="tutorial-btn tutorial-btn-ghost tutorial-btn-sm"
            onClick={prevStep}
          >
            戻る
          </button>
        )}

        {!onTargetRoute ? (
          <button
            type="button"
            className="tutorial-btn tutorial-btn-primary tutorial-btn-sm tutorial-btn-grow"
            onClick={() => goToStep(state.stepIndex)}
          >
            <span>{currentChapter.routeLabel}</span>
            <ArrowRightIcon />
          </button>
        ) : currentStepCompleted ? (
          <button
            type="button"
            className="tutorial-btn tutorial-btn-primary tutorial-btn-sm tutorial-btn-grow"
            onClick={nextStep}
          >
            <span>{currentChapter.nextCta}</span>
            <ArrowRightIcon />
          </button>
        ) : (
          <button
            type="button"
            className="tutorial-btn tutorial-btn-secondary tutorial-btn-sm tutorial-btn-grow"
            onClick={nextStep}
          >
            <span>{state.stepIndex === TUTORIAL_CHAPTERS.length - 1 ? '完了画面へ' : 'スキップして次へ'}</span>
            <ArrowRightIcon />
          </button>
        )}
      </div>
    </aside>
  );
}
