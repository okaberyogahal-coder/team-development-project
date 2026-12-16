'use client';

import {useEffect, useRef, type CSSProperties} from 'react';
import type {PlazaHostHudAction, PlazaHostHudState} from '../../shared/plaza-hud';
import {findPlazaRoom, PLAZA_ROOM_CAPACITY, PLAZA_ROOMS} from '../../shared/plaza-rooms';

const PILLARS = [
  {
    id: 'learn',
    title: '学ぶ',
    caption: 'みんなの動画や資料を自分のペースで学べます',
    accent: '#2563eb',
  },
  {
    id: 'teach',
    title: '教える',
    caption: 'あなたの経験や知恵を教材にして届けられます',
    accent: '#0d9488',
  },
  {
    id: 'connect',
    title: 'つながる',
    caption: '4つの交流室で世代を超えて気軽に話せます',
    accent: '#ea580c',
  },
  {
    id: 'navi',
    title: '未来ナビ',
    caption: '興味や経験から次の一歩をAIが提案します',
    accent: '#7c3aed',
  },
] as const;

const DOCK_ITEMS = [
  {index: 0, key: '1', label: '学ぶ', accent: '#2563eb'},
  {index: 1, key: '2', label: '教える', accent: '#0d9488'},
  {index: 2, key: '3', label: 'つながる', accent: '#ea580c'},
  {index: 3, key: '4', label: '未来ナビ', accent: '#7c3aed'},
  {index: 4, key: '5', label: 'プロフィール', accent: ''},
  {index: 5, key: '6', label: 'ヘルプ', accent: ''},
] as const;

const SCALE_OPTIONS = [
  {label: 'ふつう', value: 1},
  {label: '大きい', value: 1.15},
  {label: 'とても大きい', value: 1.35},
] as const;

const HELP_CONTROLS = [
  {label: 'まわりを見る', detail: '左右どちらかのドラッグ、または Q / E キー。ホイールでズーム、V キーでマウス固定。'},
  {label: '歩く・ジャンプ', detail: 'W A S D または矢印キー（Shift で速く、Space でジャンプ）。地面クリックで自動移動。'},
  {label: 'メニューを開く', detail: '1 学ぶ / 2 教える / 3 つながる / 4 未来ナビ / 5 プロフィール / 6 ヘルプ。'},
  {label: '交流・着席・入室', detail: 'ベンチ・入口・人に近づいて E（または Enter）キー。参加者クリックでプロフィール表示。'},
  {label: '視点をもどす', detail: 'R キー、または下の「視点をもどす」ボタン。'},
  {label: '画面を閉じる', detail: '右上の「閉じる」ボタン、または Esc キー。パネルを開いている間は歩きません。'},
] as const;

function DockIcon({index}: {index: number}) {
  switch (index) {
    case 0:
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
          <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
        </svg>
      );
    case 1:
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      );
    case 2:
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case 3:
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
        </svg>
      );
    case 4:
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="8" r="4" />
          <path d="M20 21a8 8 0 0 0-16 0" />
        </svg>
      );
    default:
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
          <path d="M12 17h.01" />
        </svg>
      );
  }
}

function ArrowRightIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

function UsersSmallIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function CompassSmallIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
    </svg>
  );
}

function TopicsIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function scaleKey(userScale: number): 'normal' | 'large' | 'xlarge' {
  if (userScale >= 1.28) return 'xlarge';
  if (userScale >= 1.08) return 'large';
  return 'normal';
}

export function PlazaWorldHud({
  state,
  inRoom,
  onAction,
  onFocusCanvas,
}: {
  state: PlazaHostHudState | null;
  inRoom: boolean;
  onAction: (action: PlazaHostHudAction) => void;
  onFocusCanvas: () => void;
}) {
  const modalBodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!state) return;
    function onKeyDown(event: KeyboardEvent) {
      if (!state || event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableElement(event.target)) return;
      if (document.querySelector('dialog[open]')) return;

      if (state.panel === 'Intro') {
        if (event.key === 'Enter') {
          const active = document.activeElement;
          if (active instanceof HTMLButtonElement || active instanceof HTMLAnchorElement) return;
          event.preventDefault();
          onAction({action: 'startPlaza'});
          onFocusCanvas();
        }
        return;
      }

      if (state.panel !== 'None' && event.key === 'Escape') {
        event.preventDefault();
        onAction({action: 'back'});
        onFocusCanvas();
        return;
      }

      if (event.key >= '1' && event.key <= '6') {
        const index = Number(event.key) - 1;
        event.preventDefault();
        onAction({action: 'openMenu', index});
        return;
      }

      if (state.panel === 'None' && (event.key === 'e' || event.key === 'E') && state.prompt.kind) {
        event.preventDefault();
        onAction({action: 'activatePrompt'});
        onFocusCanvas();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state, onAction, onFocusCanvas]);

  if (!state) return null;

  const activeRoom = state.roomId ? findPlazaRoom(state.roomId) : null;
  const showHudChrome = state.panel !== 'Intro' && state.panel !== 'RoomTopics';
  const showBottomDock = state.panel === 'None';
  const showPrompt = state.panel === 'None' && Boolean(state.prompt.kind);
  const hasModal = state.panel !== 'None';
  const roomAccent = activeRoom?.accent ?? '#2563eb';

  function actAndFocus(action: PlazaHostHudAction) {
    onAction(action);
    onFocusCanvas();
  }

  function closeModal() {
    actAndFocus({action: 'back'});
  }

  function renderModal() {
    if (state === null) return null;

    const scrimClass = `plaza-hud-scrim${inRoom ? ' is-with-call' : ''}`;

    if (state.panel === 'Intro') {
      return (
        <div
          className={`${scrimClass} plaza-hud-scrim-intro`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="plaza-intro-title"
        >
          <div className="plaza-hud-modal plaza-hud-intro">
            <div className="plaza-hud-intro-brand">
              <div className="plaza-hud-intro-logo">
                <h2 id="plaza-intro-title">ミライフ</h2>
                <span className="plaza-hud-kicker">ME LIFE</span>
              </div>
              <p className="plaza-hud-intro-tagline">
                何歳からでも、新しい未来へ挑戦できる人生アップデート空間
              </p>
            </div>

            <div className="plaza-hud-intro-greeting">
              <p className="plaza-hud-intro-welcome">
                {state.authenticated
                  ? `${state.nickname || '利用者'}さん、ようこそ。`
                  : 'ゲストとして見学できます。'}
              </p>
              <p className="plaza-hud-intro-sub">
                {state.authenticated
                  ? 'マイページで設定した3Dアバターとプロフィールで参加しています。'
                  : 'ログインすると、あなたの表示名と3Dアバターで交流や教材投稿に参加できます。'}
              </p>
            </div>

            <div className="plaza-hud-pillars">
              {PILLARS.map((pillar, i) => (
                <div
                  key={pillar.id}
                  className="plaza-hud-pillar"
                  style={{'--pillar-accent': pillar.accent} as CSSProperties}
                >
                  <div className="plaza-hud-pillar-head">
                    <span className="plaza-hud-pillar-icon">
                      <DockIcon index={i} />
                    </span>
                    <strong>{pillar.title}</strong>
                  </div>
                  <p>{pillar.caption}</p>
                </div>
              ))}
            </div>

            <div className="plaza-hud-keystrip" aria-label="基本操作">
              <span><kbd>ドラッグ</kbd> 見回し</span>
              <span><kbd>W A S D</kbd> 移動</span>
              <span><kbd>1</kbd>–<kbd>6</kbd> メニュー</span>
              <span><kbd>E</kbd> 着席・入室</span>
            </div>

            <div className="plaza-hud-intro-footer">
              <p className="plaza-hud-intro-note">
                教材の投稿・閲覧やフレンド申請にはログインが必要です。
              </p>
              <div className="plaza-hud-intro-actions">
                <button
                  type="button"
                  className="plaza-hud-btn plaza-hud-btn-secondary"
                  onClick={() => onAction({action: 'openAccount'})}
                >
                  {state.authenticated ? 'マイページ' : 'ログインする'}
                </button>
                <button
                  type="button"
                  className="plaza-hud-btn plaza-hud-btn-primary"
                  onClick={() => actAndFocus({action: 'startPlaza'})}
                >
                  <span>3D広場へ参加する</span>
                  <ArrowRightIcon />
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (state.panel === 'Learn') {
      return (
        <div
          className={scrimClass}
          onClick={event => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <div
            className="plaza-hud-modal plaza-hud-modal-compact"
            role="dialog"
            aria-modal="true"
            aria-labelledby="plaza-learn-title"
            style={{'--modal-accent': '#2563eb'} as CSSProperties}
          >
            <header className="plaza-hud-modal-head">
              <div className="plaza-hud-modal-title-wrap">
                <span className="plaza-hud-modal-accent" aria-hidden="true" />
                <div>
                  <span className="plaza-hud-modal-eyebrow">学ぶ</span>
                  <h2 id="plaza-learn-title">教材ライブラリ</h2>
                </div>
              </div>
              <button type="button" className="plaza-hud-close" onClick={closeModal} aria-label="閉じる">
                <CloseIcon />
                <span>閉じる</span>
              </button>
            </header>
            <div className="plaza-hud-modal-body">
              <p className="plaza-hud-lead">
                ミライフのみんなが投稿した動画や資料を、自分のペースで学べます。
                下のボタンから公開教材ページへ移動します。
              </p>
              <div className="plaza-hud-modal-actions">
                <button
                  type="button"
                  className="plaza-hud-btn plaza-hud-btn-primary"
                  onClick={() => onAction({action: 'openMaterials', manage: false})}
                >
                  <span>公開教材を探す</span>
                  <ArrowRightIcon />
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (state.panel === 'Teach') {
      return (
        <div
          className={scrimClass}
          onClick={event => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <div
            className="plaza-hud-modal plaza-hud-modal-compact"
            role="dialog"
            aria-modal="true"
            aria-labelledby="plaza-teach-title"
            style={{'--modal-accent': '#0d9488'} as CSSProperties}
          >
            <header className="plaza-hud-modal-head">
              <div className="plaza-hud-modal-title-wrap">
                <span className="plaza-hud-modal-accent" aria-hidden="true" />
                <div>
                  <span className="plaza-hud-modal-eyebrow">教える</span>
                  <h2 id="plaza-teach-title">自分の教材</h2>
                </div>
              </div>
              <button type="button" className="plaza-hud-close" onClick={closeModal} aria-label="閉じる">
                <CloseIcon />
                <span>閉じる</span>
              </button>
            </header>
            <div className="plaza-hud-modal-body">
              <p className="plaza-hud-lead">
                動画やPDF資料を投稿して、あなたの知恵や経験をみんなに届けられます。
                下のボタンから教材管理ページへ移動します。
              </p>
              <div className="plaza-hud-modal-actions">
                <button
                  type="button"
                  className="plaza-hud-btn plaza-hud-btn-accent"
                  onClick={() => onAction({action: 'openMaterials', manage: true})}
                >
                  <span>自分の教材を管理する</span>
                  <ArrowRightIcon />
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (state.panel === 'Connect') {
      return (
        <div
          className={scrimClass}
          onClick={event => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <div
            className="plaza-hud-modal plaza-hud-modal-wide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="plaza-connect-title"
            style={{'--modal-accent': '#ea580c'} as CSSProperties}
          >
            <header className="plaza-hud-modal-head">
              <div className="plaza-hud-modal-title-wrap">
                <span className="plaza-hud-modal-accent" aria-hidden="true" />
                <div>
                  <span className="plaza-hud-modal-eyebrow">つながる</span>
                  <h2 id="plaza-connect-title">4つの交流室</h2>
                </div>
              </div>
              <button type="button" className="plaza-hud-close" onClick={closeModal} aria-label="閉じる">
                <CloseIcon />
                <span>閉じる</span>
              </button>
            </header>
            <div className="plaza-hud-modal-body">
              <p className="plaza-hud-subnote">
                各部屋{PLAZA_ROOM_CAPACITY}人まで話せます。入室時は<strong>マイクOFF</strong>で開始し、いつでも自分でONにできます。ロビーには通話はありません。
              </p>

              <div className="plaza-hud-room-grid">
                {PLAZA_ROOMS.map(room => {
                  const count = state.roomCounts[room.id] ?? 0;
                  const isCurrent = state.roomId === room.id;
                  return (
                    <article
                      key={room.id}
                      className={`plaza-hud-room-card${isCurrent ? ' is-current' : ''}`}
                      aria-label={room.name}
                      style={{'--room-accent': room.accent} as CSSProperties}
                    >
                      <div className="plaza-hud-room-head">
                        <div className="plaza-hud-room-name-wrap">
                          <span className="plaza-hud-room-dot" aria-hidden="true" />
                          <h3>{room.name}</h3>
                        </div>
                        <span className="plaza-hud-room-count">
                          {count}/{PLAZA_ROOM_CAPACITY}人
                        </span>
                      </div>
                      <p className="plaza-hud-room-caption">{room.caption}</p>
                      <div className="plaza-hud-room-actions">
                        <button
                          type="button"
                          className="plaza-hud-btn plaza-hud-btn-secondary plaza-hud-btn-sm"
                          onClick={() => actAndFocus({action: 'guideRoom', roomId: room.id})}
                        >
                          歩いて行く
                        </button>
                        <button
                          type="button"
                          className="plaza-hud-btn plaza-hud-btn-room plaza-hud-btn-sm"
                          onClick={() => onAction({action: 'enterRoom', roomId: room.id})}
                        >
                          {isCurrent ? 'この部屋にいる' : 'この部屋に入る'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              {state.connectSuggestions.length > 0 && (
                <section className="plaza-hud-section" aria-label="話が合いそうな人">
                  <div className="plaza-hud-section-head">
                    <h3>あなたと話が合いそうな人</h3>
                    <span className="plaza-hud-muted-pill">デモ人物</span>
                  </div>
                  <div className="plaza-hud-suggest-grid">
                    {state.connectSuggestions.map(person => (
                      <button
                        key={`${person.index}-${person.name}`}
                        type="button"
                        className="plaza-hud-suggest-card"
                        onClick={() => onAction({action: 'openPerson', index: person.index})}
                      >
                        <span className="plaza-hud-suggest-name">
                          <strong>{person.name}さん</strong>
                          <em className="plaza-hud-age-badge">{person.ageBadge}</em>
                        </span>
                        <span className="plaza-hud-suggest-reason">{person.reason}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (state.panel === 'RoomTopics' && state.roomTopics) {
      const rt = state.roomTopics;
      const current = rt.topics[rt.index] ?? rt.topics[0] ?? null;
      return (
        <div
          className={scrimClass}
          onClick={event => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <div
            className="plaza-hud-modal plaza-hud-modal-topics"
            role="dialog"
            aria-modal="true"
            aria-labelledby="plaza-topics-title"
            style={{'--modal-accent': rt.accent} as CSSProperties}
          >
            <header className="plaza-hud-modal-head">
              <div className="plaza-hud-modal-title-wrap">
                <span className="plaza-hud-modal-accent" aria-hidden="true" />
                <div>
                  <span className="plaza-hud-modal-eyebrow">
                    会話のお題 {rt.topics.length > 0 ? `${rt.index + 1}/${rt.topics.length}` : ''}
                  </span>
                  <h2 id="plaza-topics-title">{rt.roomName}のお題</h2>
                </div>
              </div>
              <button type="button" className="plaza-hud-close" onClick={closeModal} aria-label="閉じる">
                <CloseIcon />
                <span>閉じる</span>
              </button>
            </header>

            <div className="plaza-hud-modal-body" ref={modalBodyRef}>
              {current ? (
                <>
                  <div className="plaza-hud-topic-spotlight">
                    <h3>{current.title}</h3>
                    <p className="plaza-hud-topic-prompt">{current.prompt}</p>
                    {current.hints.length > 0 && (
                      <div className="plaza-hud-topic-hints">
                        <span className="plaza-hud-topic-hints-label">会話を広げるヒント</span>
                        <ul>
                          {current.hints.map((hint, idx) => (
                            <li key={idx}>{hint}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="plaza-hud-topic-next-row">
                      <button
                        type="button"
                        className="plaza-hud-btn plaza-hud-btn-accent plaza-hud-btn-sm"
                        onClick={() => {
                          onAction({action: 'nextTopic'});
                          modalBodyRef.current?.scrollTo({top: 0, behavior: 'smooth'});
                        }}
                      >
                        <span>次のお題へ</span>
                        <ArrowRightIcon />
                      </button>
                    </div>
                  </div>

                  <section className="plaza-hud-section" aria-label="ほかのお題を選ぶ">
                    <div className="plaza-hud-section-head">
                      <h3>ほかのお題を選ぶ</h3>
                    </div>
                    <div className="plaza-hud-topic-list">
                      {rt.topics.map((topic, idx) => {
                        const active = idx === rt.index;
                        return (
                          <button
                            key={topic.id}
                            type="button"
                            className={`plaza-hud-topic-item${active ? ' is-active' : ''}`}
                            aria-current={active ? 'true' : undefined}
                            onClick={() => {
                              onAction({action: 'selectTopic', index: idx});
                              modalBodyRef.current?.scrollTo({top: 0, behavior: 'smooth'});
                            }}
                          >
                            <span className="plaza-hud-topic-num">{idx + 1}</span>
                            <span className="plaza-hud-topic-item-title">{topic.title}</span>
                            {active && <span className="plaza-hud-topic-active-tag">選択中</span>}
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  <p className="plaza-hud-footnote">
                    順番に話してみましょう。答えにくいときはパスして大丈夫です。
                  </p>
                </>
              ) : (
                <p className="plaza-hud-lead">この部屋のお題はまだありません。</p>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (state.panel === 'Profile') {
      const p = state.profile;
      return (
        <div
          className={scrimClass}
          onClick={event => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <div
            className="plaza-hud-modal plaza-hud-modal-medium"
            role="dialog"
            aria-modal="true"
            aria-labelledby="plaza-profile-title"
            style={{'--modal-accent': '#2563eb'} as CSSProperties}
          >
            <header className="plaza-hud-modal-head">
              <div className="plaza-hud-modal-title-wrap">
                <span className="plaza-hud-modal-accent" aria-hidden="true" />
                <div>
                  <span className="plaza-hud-modal-eyebrow">プロフィール</span>
                  <h2 id="plaza-profile-title">わたしのプロフィール</h2>
                </div>
              </div>
              <button type="button" className="plaza-hud-close" onClick={closeModal} aria-label="閉じる">
                <CloseIcon />
                <span>閉じる</span>
              </button>
            </header>
            <div className="plaza-hud-modal-body">
              <div className="plaza-hud-profile-hero">
                <div className="plaza-hud-profile-name-row">
                  <h3>{p.name || 'ゲスト'}{p.authenticated ? 'さん' : ''}</h3>
                  <span className={`plaza-hud-auth-pill${p.authenticated ? ' is-auth' : ''}`}>
                    {p.authenticated ? '参加中' : 'ゲスト見学中'}
                  </span>
                </div>
                <p>
                  {p.authenticated
                    ? '設定済みの3Dアバターとプロフィールで参加しています。'
                    : 'ログインすると、登録したプロフィールと3Dアバターで参加できます。'}
                </p>
              </div>

              <div className="plaza-hud-chip-group">
                <h4>教えられること</h4>
                {p.teaches.length > 0 ? (
                  <div className="plaza-hud-chips">
                    {p.teaches.map((item, idx) => (
                      <span key={`${item}-${idx}`} className="plaza-hud-chip plaza-hud-chip-teach">
                        {item}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="plaza-hud-empty-inline">まだ登録されていません</p>
                )}
              </div>

              <div className="plaza-hud-chip-group">
                <h4>学びたいこと</h4>
                {p.learns.length > 0 ? (
                  <div className="plaza-hud-chips">
                    {p.learns.map((item, idx) => (
                      <span key={`${item}-${idx}`} className="plaza-hud-chip plaza-hud-chip-learn">
                        {item}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="plaza-hud-empty-inline">まだ登録されていません</p>
                )}
              </div>

              <p className="plaza-hud-footnote">
                プロフィールや3Dアバターの変更はマイページから行えます。
              </p>

              <div className="plaza-hud-modal-actions">
                <button
                  type="button"
                  className="plaza-hud-btn plaza-hud-btn-primary"
                  onClick={() => onAction({action: 'openAccount'})}
                >
                  <span>{p.authenticated ? 'マイページをひらく' : 'ログインする'}</span>
                  <ArrowRightIcon />
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (state.panel === 'Person' && state.person) {
      const person = state.person;
      return (
        <div
          className={scrimClass}
          onClick={event => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <div
            className="plaza-hud-modal plaza-hud-modal-medium"
            role="dialog"
            aria-modal="true"
            aria-labelledby="plaza-person-title"
            style={{'--modal-accent': '#2563eb'} as CSSProperties}
          >
            <header className="plaza-hud-modal-head">
              <div className="plaza-hud-modal-title-wrap">
                <span className="plaza-hud-modal-accent" aria-hidden="true" />
                <div>
                  <span className="plaza-hud-modal-eyebrow">デモ人物のプロフィール</span>
                  <h2 id="plaza-person-title">{person.name}さん</h2>
                </div>
              </div>
              <button type="button" className="plaza-hud-close" onClick={closeModal} aria-label="閉じる">
                <CloseIcon />
                <span>閉じる</span>
              </button>
            </header>
            <div className="plaza-hud-modal-body">
              <div className="plaza-hud-person-badges">
                {person.ageBadge && <span className="plaza-hud-age-badge">{person.ageBadge}</span>}
                <span className="plaza-hud-muted-pill">デモ人物（実際の参加者ではありません）</span>
              </div>
              {person.bio && <p className="plaza-hud-lead">{person.bio}</p>}

              <div className="plaza-hud-chip-group">
                <h4>教えられること</h4>
                {person.teaches.length > 0 ? (
                  <div className="plaza-hud-chips">
                    {person.teaches.map((item, idx) => (
                      <span key={`${item}-${idx}`} className="plaza-hud-chip plaza-hud-chip-teach">
                        {item}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="plaza-hud-empty-inline">登録なし</p>
                )}
              </div>

              <div className="plaza-hud-chip-group">
                <h4>学びたいこと</h4>
                {person.learns.length > 0 ? (
                  <div className="plaza-hud-chips">
                    {person.learns.map((item, idx) => (
                      <span key={`${item}-${idx}`} className="plaza-hud-chip plaza-hud-chip-learn">
                        {item}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="plaza-hud-empty-inline">登録なし</p>
                )}
              </div>

              <div className="plaza-hud-chip-group">
                <h4>資格（自己申告）</h4>
                {person.quals.length > 0 ? (
                  <ul className="plaza-hud-qual-list">
                    {person.quals.map((qual, idx) => (
                      <li key={`${qual}-${idx}`}>{qual}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="plaza-hud-empty-inline">登録なし</p>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (state.panel === 'Help') {
      return (
        <div
          className={scrimClass}
          onClick={event => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <div
            className="plaza-hud-modal plaza-hud-modal-wide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="plaza-help-title"
            style={{'--modal-accent': '#2563eb'} as CSSProperties}
          >
            <header className="plaza-hud-modal-head">
              <div className="plaza-hud-modal-title-wrap">
                <span className="plaza-hud-modal-accent" aria-hidden="true" />
                <div>
                  <span className="plaza-hud-modal-eyebrow">ヘルプ</span>
                  <h2 id="plaza-help-title">使い方と設定</h2>
                </div>
              </div>
              <button type="button" className="plaza-hud-close" onClick={closeModal} aria-label="閉じる">
                <CloseIcon />
                <span>閉じる</span>
              </button>
            </header>
            <div className="plaza-hud-modal-body">
              <div className="plaza-hud-help-grid">
                {HELP_CONTROLS.map(item => (
                  <div key={item.label} className="plaza-hud-help-item">
                    <strong>{item.label}</strong>
                    <p>{item.detail}</p>
                  </div>
                ))}
              </div>

              <div className="plaza-hud-settings">
                <div className="plaza-hud-setting-row">
                  <span className="plaza-hud-setting-label">文字の大きさ</span>
                  <div className="plaza-hud-segmented" role="group" aria-label="文字の大きさ">
                    {SCALE_OPTIONS.map(opt => {
                      const active = Math.abs(state.userScale - opt.value) < 0.04;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          className={`plaza-hud-seg-btn${active ? ' is-active' : ''}`}
                          aria-pressed={active}
                          onClick={() => onAction({action: 'setUserScale', value: opt.value})}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="plaza-hud-setting-row">
                  <span className="plaza-hud-setting-label">まわりを見る速さ</span>
                  <div className="plaza-hud-stepper">
                    <button
                      type="button"
                      className="plaza-hud-step-btn"
                      aria-label="まわりを見る速さを下げる"
                      disabled={state.lookSensitivity <= 0.31}
                      onClick={() =>
                        onAction({
                          action: 'setLookSensitivity',
                          value: Math.max(0.3, Math.round((state.lookSensitivity - 0.2) * 10) / 10),
                        })
                      }
                    >
                      −
                    </button>
                    <span className="plaza-hud-step-value">{state.lookSensitivity.toFixed(1)}</span>
                    <button
                      type="button"
                      className="plaza-hud-step-btn"
                      aria-label="まわりを見る速さを上げる"
                      disabled={state.lookSensitivity >= 3.99}
                      onClick={() =>
                        onAction({
                          action: 'setLookSensitivity',
                          value: Math.min(4, Math.round((state.lookSensitivity + 0.2) * 10) / 10),
                        })
                      }
                    >
                      ＋
                    </button>
                  </div>
                </div>
              </div>

              <div className="plaza-hud-modal-actions">
                <button
                  type="button"
                  className="plaza-hud-btn plaza-hud-btn-secondary"
                  onClick={() => actAndFocus({action: 'resetView'})}
                >
                  視点をもどす
                </button>
                <button
                  type="button"
                  className="plaza-hud-btn plaza-hud-btn-primary"
                  onClick={() => actAndFocus({action: 'resetSpawn'})}
                >
                  はじめの場所にもどる
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return null;
  }

  return (
    <div className="plaza-hud-root" data-hud-scale={scaleKey(state.userScale)}>
      {showHudChrome && (
        <aside className="plaza-hud-status" aria-label="現在地と参加状況">
          <div className="plaza-hud-status-loc">
            <span
              className="plaza-hud-status-dot"
              style={{backgroundColor: activeRoom ? roomAccent : '#0d9488'}}
              aria-hidden="true"
            />
            <span className="plaza-hud-status-name">
              {activeRoom ? activeRoom.name : 'ロビー・庭'}
            </span>
            {activeRoom && (
              <span className="plaza-hud-status-cap">
                {state.roomCount}/{PLAZA_ROOM_CAPACITY}人
              </span>
            )}
          </div>
          <div className="plaza-hud-status-meta">
            <UsersSmallIcon />
            <span>
              広場の参加者 <strong>{state.participantCount}</strong>/50人
            </span>
          </div>
          {activeRoom && (
            <div className="plaza-hud-status-actions">
              <button
                type="button"
                className="plaza-hud-status-btn plaza-hud-status-btn-primary"
                onClick={() => onAction({action: 'openRoomTopics'})}
              >
                <TopicsIcon />
                <span>お題を選ぶ</span>
              </button>
              <button
                type="button"
                className="plaza-hud-status-btn"
                onClick={() => actAndFocus({action: 'leaveRoom'})}
              >
                ロビーへ戻る
              </button>
            </div>
          )}
        </aside>
      )}

      {showHudChrome && state.guide.active && (
        <div
          className={`plaza-hud-guide${inRoom ? ' is-below-call' : ''}`}
          role="status"
          aria-live="polite"
        >
          <CompassSmallIcon />
          <span className="plaza-hud-guide-label">
            案内中 <strong>{state.guide.label}</strong>
          </span>
          <span className="plaza-hud-guide-arrow" aria-hidden="true">
            {state.guide.arrow}
          </span>
          <span className="plaza-hud-guide-dist">あと{state.guide.distance}m</span>
          <button
            type="button"
            className="plaza-hud-guide-stop"
            onClick={() => actAndFocus({action: 'stopGuide'})}
          >
            案内をやめる
          </button>
        </div>
      )}

      {showPrompt && (
        <div
          className="plaza-hud-prompt"
          style={{'--prompt-accent': state.prompt.accent} as CSSProperties}
          role="region"
          aria-label="近くのものへの操作"
        >
          <span className="plaza-hud-prompt-bar" aria-hidden="true" />
          <div className="plaza-hud-prompt-copy">
            <strong>{state.prompt.title}</strong>
            <span>{state.prompt.sub}</span>
          </div>
          <div className="plaza-hud-prompt-actions">
            <button
              type="button"
              className="plaza-hud-prompt-btn"
              onClick={() => actAndFocus({action: 'activatePrompt'})}
            >
              {state.prompt.button}
            </button>
            {state.prompt.dismissible && (
              <button
                type="button"
                className="plaza-hud-prompt-dismiss"
                aria-label="案内を閉じる"
                onClick={() => actAndFocus({action: 'dismissPrompt'})}
              >
                <CloseIcon />
              </button>
            )}
          </div>
        </div>
      )}

      {showBottomDock && (
        <nav className="plaza-hud-dock" aria-label="広場のメニュー">
          {DOCK_ITEMS.map(item => (
            <button
              key={item.index}
              type="button"
              className="plaza-hud-dock-btn"
              style={item.accent ? ({'--dock-accent': item.accent} as CSSProperties) : undefined}
              onClick={() => onAction({action: 'openMenu', index: item.index})}
            >
              <kbd className="plaza-hud-key">{item.key}</kbd>
              <span className="plaza-hud-dock-icon">
                <DockIcon index={item.index} />
              </span>
              <span className="plaza-hud-dock-label">{item.label}</span>
            </button>
          ))}
        </nav>
      )}

      {state.toastText && (
        <div
          key={state.toastSeq}
          className={`plaza-hud-toast${showPrompt ? ' is-above-prompt' : ''}${hasModal ? ' is-modal-toast' : ''}`}
          role="status"
          aria-live="polite"
        >
          {state.toastText}
        </div>
      )}

      {renderModal()}
    </div>
  );
}
