'use client';

import {useEffect, useRef, useState, type FormEvent} from 'react';
import {findPlazaRoom, type PlazaRoomId} from '../../shared/plaza-rooms';
import {PLAZA_SPEECH_MAX_LENGTH} from '../../shared/plaza-world';
import type {PlazaSpeechEntry, PlazaSpeechSendResult} from './usePlazaWorld';

const QUICK_PHRASES = [
  'こんにちは！',
  'ありがとう！',
  'なるほど！',
  'またね！',
] as const;

function BubbleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m22 2-7 20-4-9-9-4Z" />
      <path d="M22 2 11 13" />
    </svg>
  );
}

export function PlazaSpeechBar({
  currentRoomId,
  speechLog,
  sendSpeech,
  focusCanvas,
}: {
  currentRoomId: PlazaRoomId | null;
  speechLog: readonly PlazaSpeechEntry[];
  sendSpeech: (text: string) => PlazaSpeechSendResult;
  focusCanvas: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [seenCount, setSeenCount] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const composingRef = useRef(false);

  const room = currentRoomId ? findPlazaRoom(currentRoomId) : null;
  const scopeLabel = room ? `${room.name}のみ` : 'ロビー全体';
  const charCount = Array.from(draft).length;
  const effectiveSeen = open ? speechLog.length : Math.min(seenCount, speechLog.length);
  const unreadCount = Math.max(0, speechLog.length - effectiveSeen);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    }
  }, [open]);

  function openBar() {
    setSeenCount(speechLog.length);
    setError('');
    setOpen(true);
  }

  function closeBar() {
    setSeenCount(speechLog.length);
    setOpen(false);
    setShowLog(false);
    setError('');
    focusCanvas();
  }

  function submitText(text: string, clearDraft: boolean) {
    const res = sendSpeech(text);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError('');
    setSeenCount(speechLog.length + 1);
    if (clearDraft) setDraft('');
    focusCanvas();
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (composingRef.current) return;
    if (!draft.trim()) return;
    submitText(draft, true);
  }

  return (
    <section className={`world-speech-dock${open ? ' is-open' : ''}`} aria-label="頭上テキストバブル">
      {open && (
        <div className="world-speech-card">
          <div className="world-speech-head">
            <span className="world-speech-title">
              <BubbleIcon />
              <span>ひとことバブル</span>
              <em className="world-speech-scope">{scopeLabel}</em>
            </span>
            <div className="world-speech-head-actions">
              <button
                type="button"
                className={`world-speech-mini-btn ${showLog ? 'is-active' : ''}`}
                onClick={() => setShowLog(prev => !prev)}
                aria-pressed={showLog}
              >
                履歴{speechLog.length > 0 ? ` (${speechLog.length})` : ''}
              </button>
              <button
                type="button"
                className="world-speech-mini-btn"
                onClick={closeBar}
                aria-label="ひとこと入力を閉じる"
              >
                閉じる
              </button>
            </div>
          </div>

          {showLog && (
            <div className="world-speech-log" role="log" aria-live="polite">
              {speechLog.length === 0 ? (
                <p className="world-speech-log-empty">まだ発言はありません。</p>
              ) : (
                <ul>
                  {speechLog.map(item => (
                    <li key={item.key} className={item.isSelf ? 'is-self' : ''}>
                      <strong>{item.isSelf ? 'あなた' : item.nickname}</strong>
                      <span>{item.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="world-speech-quick" role="group" aria-label="定型ひとこと">
            {QUICK_PHRASES.map(phrase => (
              <button
                key={phrase}
                type="button"
                className="world-speech-chip"
                onClick={() => submitText(phrase, false)}
              >
                {phrase}
              </button>
            ))}
          </div>

          <form className="world-speech-form" onSubmit={handleSubmit}>
            <input
              ref={inputRef}
              type="text"
              className="world-speech-input"
              value={draft}
              maxLength={PLAZA_SPEECH_MAX_LENGTH}
              placeholder="ひとこと入力…（Enterで送信）"
              aria-label="頭上バブルに表示するメッセージ"
              onChange={event => {
                setDraft(event.target.value);
                if (error) setError('');
              }}
              onCompositionStart={() => { composingRef.current = true; }}
              onCompositionEnd={() => { composingRef.current = false; }}
              onKeyDown={event => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  closeBar();
                } else if (event.key === 'Enter' && (composingRef.current || event.nativeEvent.isComposing)) {
                  event.preventDefault();
                }
              }}
            />
            {charCount >= 40 && (
              <span className="world-speech-count" aria-live="polite">
                {charCount}/{PLAZA_SPEECH_MAX_LENGTH}
              </span>
            )}
            <button
              type="submit"
              className="world-speech-send"
              disabled={!draft.trim()}
              aria-label="送信"
            >
              <SendIcon />
              <span>送信</span>
            </button>
          </form>

          {error && (
            <p className="world-speech-error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
      <button
        type="button"
        className={`world-speech-trigger${open ? ' is-open' : ''}`}
        onClick={open ? closeBar : openBar}
        aria-expanded={open}
        title="アバターの頭上にふきだしを表示してひとこと話す"
      >
        <BubbleIcon />
        <span>ひとこと</span>
        {unreadCount > 0 && (
          <span className="world-speech-unread" aria-label={`新着${unreadCount}件`}>
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
    </section>
  );
}
