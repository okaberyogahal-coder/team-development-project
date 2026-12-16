'use client';

import {useEffect, useState} from 'react';
import type {PlazaEmoteId} from '../../shared/plaza-world';

export const EMOTE_ITEMS: readonly {id: PlazaEmoteId; label: string}[] = [
  {id: 'wave', label: '手を振る'},
  {id: 'clap', label: '拍手'},
  {id: 'cheer', label: 'ガッツポーズ'},
  {id: 'bow', label: 'お辞儀'},
];

function EmoteIcon({id}: {id: PlazaEmoteId | 'menu'}) {
  switch (id) {
    case 'wave':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 11V6a2 2 0 0 0-4 0v4" />
          <path d="M14 10V4a2 2 0 0 0-4 0v6" />
          <path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
          <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
        </svg>
      );
    case 'clap':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M11 4.5 13 2" />
          <path d="M16.5 7 19 5.5" />
          <path d="M6.5 7 4 5.5" />
          <path d="M8.5 12.5 5 16a2 2 0 0 0 2.8 2.8l3.7-3.7" />
          <path d="M15.5 12.5 19 16a2 2 0 0 1-2.8 2.8l-3.7-3.7" />
          <path d="M9 12a3 3 0 0 1 6 0v2H9z" />
        </svg>
      );
    case 'cheer':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="5" r="2.2" />
          <path d="M5 7l4 4v9" />
          <path d="M19 7l-4 4v9" />
          <path d="M9 14h6" />
        </svg>
      );
    case 'bow':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="16.5" cy="7.5" r="2.3" />
          <path d="M8 20v-7l6-3" />
          <path d="M11 20v-6.5l4.5-2" />
        </svg>
      );
    default:
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" />
          <path d="M8.5 14.5s1.4 2 3.5 2 3.5-2 3.5-2" />
          <line x1="9" x2="9.01" y1="9.5" y2="9.5" strokeWidth="2.6" />
          <line x1="15" x2="15.01" y1="9.5" y2="9.5" strokeWidth="2.6" />
        </svg>
      );
  }
}

function CameraIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <circle cx="12" cy="13" r="3.2" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
    </svg>
  );
}

function TagIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <line x1="7" x2="17" y1="10" y2="10" />
      <line x1="7" x2="13" y1="14" y2="14" />
    </svg>
  );
}

function buildPhotoFilename(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `mirailife-plaza-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.png`;
}

export function PlazaQuickTools({
  hasSpeechBar,
  onEmote,
  onOpenPhotoMode,
  onFocusCanvas,
}: {
  hasSpeechBar: boolean;
  onEmote: (emote: PlazaEmoteId) => void;
  onOpenPhotoMode: () => void;
  onFocusCanvas: () => void;
}) {
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [recentEmote, setRecentEmote] = useState<PlazaEmoteId | null>(null);

  useEffect(() => {
    if (!recentEmote) return;
    const timer = window.setTimeout(() => setRecentEmote(null), 1600);
    return () => window.clearTimeout(timer);
  }, [recentEmote]);

  useEffect(() => {
    if (!emoteOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setEmoteOpen(false);
        onFocusCanvas();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [emoteOpen, onFocusCanvas]);

  function triggerEmote(emote: PlazaEmoteId) {
    setRecentEmote(emote);
    setEmoteOpen(false);
    onEmote(emote);
    onFocusCanvas();
  }

  return (
    <div
      className={`world-quick-tools${hasSpeechBar ? ' is-after-speech' : ''}`}
      role="region"
      aria-label="アクションと写真撮影"
    >
      {emoteOpen && (
        <div className="world-emote-popover" role="group" aria-label="エモートを選ぶ">
          {EMOTE_ITEMS.map(item => (
            <button
              key={item.id}
              type="button"
              className={`world-emote-item${recentEmote === item.id ? ' is-active' : ''}`}
              onClick={() => triggerEmote(item.id)}
            >
              <EmoteIcon id={item.id} />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}

      <div className="world-quick-tools-row">
        <button
          type="button"
          className={`world-quick-pill${emoteOpen ? ' is-open' : ''}`}
          aria-expanded={emoteOpen}
          onClick={() => setEmoteOpen(prev => !prev)}
          title="手を振る・拍手などのリアクションをする"
        >
          <EmoteIcon id="menu" />
          <span>アクション</span>
        </button>

        <button
          type="button"
          className="world-quick-pill"
          onClick={() => {
            setEmoteOpen(false);
            onOpenPhotoMode();
          }}
          title="UIを隠して3D広場の記念写真を撮影する"
        >
          <CameraIcon />
          <span>撮影</span>
        </button>
      </div>
    </div>
  );
}

export function PlazaPhotoOverlay({
  hideWorldLabels,
  capturing,
  flashSeq,
  capturedUrl,
  onToggleLabels,
  onEmote,
  onCapture,
  onClearCapture,
  onExit,
  onFocusCanvas,
}: {
  hideWorldLabels: boolean;
  capturing: boolean;
  flashSeq: number;
  capturedUrl: string | null;
  onToggleLabels: () => void;
  onEmote: (emote: PlazaEmoteId) => void;
  onCapture: () => void;
  onClearCapture: () => void;
  onExit: () => void;
  onFocusCanvas: () => void;
}) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (capturedUrl) {
          onClearCapture();
          onFocusCanvas();
        } else {
          onExit();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [capturedUrl, onClearCapture, onExit, onFocusCanvas]);

  return (
    <div className="plaza-photo-overlay" role="region" aria-label="フォトモード">
      <div className="plaza-photo-frame" aria-hidden="true">
        <span className="plaza-photo-corner is-tl" />
        <span className="plaza-photo-corner is-tr" />
        <span className="plaza-photo-corner is-bl" />
        <span className="plaza-photo-corner is-br" />
      </div>

      {flashSeq > 0 && <div key={flashSeq} className="plaza-photo-flash" aria-hidden="true" />}

      {!capturedUrl && (
        <>
          <div className="plaza-photo-hint" aria-live="polite">
            ドラッグで角度調整・ホイールでズーム・ポーズを選んで撮影できます
          </div>

          <div className="plaza-photo-bar">
            <div className="plaza-photo-poses" role="group" aria-label="ポーズをとる">
              {EMOTE_ITEMS.map(item => (
                <button
                  key={item.id}
                  type="button"
                  className="plaza-photo-btn"
                  onClick={() => {
                    onEmote(item.id);
                    onFocusCanvas();
                  }}
                >
                  <EmoteIcon id={item.id} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>

            <span className="plaza-photo-divider" aria-hidden="true" />

            <button
              type="button"
              className={`plaza-photo-btn${!hideWorldLabels ? ' is-toggled' : ''}`}
              aria-pressed={!hideWorldLabels}
              onClick={() => {
                onToggleLabels();
                onFocusCanvas();
              }}
              title="3D空間の名前や看板を写真に含めるか切り替え"
            >
              <TagIcon />
              <span>{hideWorldLabels ? '名前なし' : '名前あり'}</span>
            </button>

            <button
              type="button"
              className="plaza-photo-btn plaza-photo-shutter"
              disabled={capturing}
              onClick={onCapture}
            >
              <CameraIcon />
              <span>{capturing ? '撮影中…' : '撮影する'}</span>
            </button>

            <button
              type="button"
              className="plaza-photo-btn"
              onClick={onExit}
            >
              終了
            </button>
          </div>
        </>
      )}

      {capturedUrl && (
        <div
          className="plaza-photo-preview-scrim"
          role="dialog"
          aria-modal="true"
          aria-labelledby="plaza-photo-preview-title"
          onClick={event => {
            if (event.target === event.currentTarget) {
              onClearCapture();
              onFocusCanvas();
            }
          }}
        >
          <div className="plaza-photo-preview-card">
            <header className="plaza-photo-preview-head">
              <h2 id="plaza-photo-preview-title">記念写真が撮れました</h2>
              <button
                type="button"
                className="plaza-photo-btn"
                onClick={() => {
                  onClearCapture();
                  onFocusCanvas();
                }}
              >
                撮り直す
              </button>
            </header>
            <div className="plaza-photo-preview-stage">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={capturedUrl} alt="ミライフ広場で撮影した記念写真" />
            </div>
            <div className="plaza-photo-preview-actions">
              <a
                className="plaza-photo-btn plaza-photo-shutter"
                href={capturedUrl}
                download={buildPhotoFilename()}
              >
                <DownloadIcon />
                <span>PNGを保存</span>
              </a>
              <button
                type="button"
                className="plaza-photo-btn"
                onClick={onExit}
              >
                広場へ戻る
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
