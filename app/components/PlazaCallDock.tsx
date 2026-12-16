'use client';

import {useState} from 'react';
import {
  findPlazaRoom,
  PLAZA_ROOM_CAPACITY,
  type PlazaRoomId,
} from '../../shared/plaza-rooms';
import type {PlazaCallState} from './usePlazaCall';

function MicIcon({on}: {on: boolean}) {
  if (on) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
        <line x1="12" x2="12" y1="19" y2="22" />
      </svg>
    );
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="2" x2="22" y1="2" y2="22" />
      <path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2" />
      <path d="M5 10v2a7 7 0 0 0 12 5" />
      <path d="M15 9.34V5a3 3 0 0 0-5.68-1.33" />
      <path d="M9 9v3a3 3 0 0 0 5.12 2.12" />
      <line x1="12" x2="12" y1="19" y2="22" />
    </svg>
  );
}

function SpeakerIcon({muted}: {muted: boolean}) {
  if (muted) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5 6 9H2v6h4l5 4V5Z" />
        <line x1="22" x2="16" y1="9" y2="15" />
        <line x1="16" x2="22" y1="9" y2="15" />
      </svg>
    );
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5 6 9H2v6h4l5 4V5Z" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function statusBadgeText(status: PlazaCallState['status']): string {
  switch (status) {
    case 'connected': return '音声接続中';
    case 'connecting': return '接続中…';
    case 'reconnecting': return '再接続中…';
    case 'unavailable': return '通話未設定';
    case 'error': return '通話停止';
    default: return '';
  }
}

export function PlazaCallDock({
  roomId,
  roomCount,
  call,
  onLeaveRoom,
  onFocusCanvas,
}: {
  roomId: PlazaRoomId;
  roomCount: number;
  call: PlazaCallState;
  onLeaveRoom: () => void;
  onFocusCanvas?: () => void;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const room = findPlazaRoom(roomId);
  if (!room) return null;

  const canToggleMic = call.status === 'connected' && !call.micBusy;
  const speakingCount = call.participants.filter(p => p.isSpeaking).length;
  const badgeText = statusBadgeText(call.status);
  const displayCount = Math.max(roomCount, call.participants.length, 1);

  return (
    <section
      className="world-call-dock"
      aria-label={`${room.name}の音声通話コントロール`}
      data-call-status={call.status}
      onClick={event => {
        if (event.detail > 0 && event.target instanceof HTMLElement && event.target.closest('button')) {
          onFocusCanvas?.();
        }
      }}
    >
      <div className="world-call-bar">
        <div className="world-call-room">
          <span
            className="world-call-room-dot"
            style={{backgroundColor: room.accent}}
            aria-hidden="true"
          />
          <span className="world-call-room-name">{room.name}</span>
          {badgeText && (
            <span className={`world-call-badge world-call-badge-${call.status}`}>
              {badgeText}
            </span>
          )}
        </div>

        <div className="world-call-actions">
          <button
            type="button"
            className={`world-call-btn world-call-mic-btn ${call.micEnabled ? 'is-on' : 'is-off'}`}
            onClick={() => void call.toggleMic()}
            disabled={!canToggleMic}
            aria-pressed={call.micEnabled}
            title={
              call.status !== 'connected'
                ? '音声通話に接続されるとマイクを切り替えられます'
                : call.micEnabled
                  ? 'マイクをOFFにする'
                  : 'マイクをONにする'
            }
          >
            <MicIcon on={call.micEnabled} />
            <span>{call.micBusy ? '切替中…' : call.micEnabled ? 'マイク ON' : 'マイク OFF'}</span>
          </button>

          <button
            type="button"
            className={`world-call-btn world-call-icon-btn ${call.speakerMuted ? 'is-muted' : ''}`}
            onClick={call.toggleSpeakerMuted}
            disabled={call.status !== 'connected'}
            aria-pressed={call.speakerMuted}
            aria-label={call.speakerMuted ? '相手の音声ミュートを解除' : '相手の音声をミュート'}
            title={call.speakerMuted ? '相手の音声ミュートを解除' : '相手の音声をミュート'}
          >
            <SpeakerIcon muted={call.speakerMuted} />
          </button>

          <button
            type="button"
            className={`world-call-btn world-call-members-btn ${speakingCount > 0 ? 'has-speaker' : ''}`}
            onClick={() => setDrawerOpen(prev => !prev)}
            aria-expanded={drawerOpen}
            title="同室の通話参加者を見る"
          >
            <UsersIcon />
            <span>{displayCount}/{PLAZA_ROOM_CAPACITY}</span>
          </button>

          {call.status === 'error' && (
            <button
              type="button"
              className="world-call-btn world-call-retry-btn"
              onClick={call.retry}
            >
              再接続
            </button>
          )}

          <button
            type="button"
            className="world-call-btn world-call-leave-btn"
            onClick={() => {
              setDrawerOpen(false);
              onLeaveRoom();
            }}
          >
            ロビーへ
          </button>
        </div>
      </div>

      {call.audioPlaybackBlocked && call.status === 'connected' && (
        <div className="world-call-notice world-call-notice-action" role="status">
          <span>ブラウザの設定により音声再生が保留されています。</span>
          <button type="button" onClick={() => void call.unlockAudio()}>
            音声を有効にする
          </button>
        </div>
      )}

      {call.micError && (
        <div className="world-call-notice world-call-notice-error" role="alert">
          <span>{call.micError}</span>
          <button type="button" onClick={call.dismissMicError} aria-label="閉じる">
            閉じる
          </button>
        </div>
      )}

      {call.statusMessage && (call.status === 'error' || call.status === 'unavailable') && (
        <div
          className={`world-call-notice ${call.status === 'error' ? 'world-call-notice-error' : 'world-call-notice-info'}`}
          role={call.status === 'error' ? 'alert' : 'status'}
        >
          <span>{call.statusMessage}</span>
          {call.status === 'error' && (
            <button type="button" onClick={call.retry}>
              再接続
            </button>
          )}
        </div>
      )}

      {drawerOpen && (
        <div className="world-call-drawer" role="region" aria-label="同室の通話参加者">
          <div className="world-call-drawer-head">
            <span>{room.name}の通話メンバー</span>
            <span>{displayCount}/{PLAZA_ROOM_CAPACITY}人</span>
          </div>
          {call.participants.length > 0 ? (
            <ul className="world-call-member-list">
              {call.participants.map(member => (
                <li
                  key={member.identity}
                  className={`world-call-member ${member.isSpeaking ? 'is-speaking' : ''}`}
                >
                  <span className="world-call-member-dot" aria-hidden="true" />
                  <span className="world-call-member-name">
                    {member.name}
                    {member.isLocal && <em>あなた</em>}
                  </span>
                  <span className={`world-call-member-mic ${member.isMicOn ? 'is-on' : 'is-off'}`}>
                    <MicIcon on={member.isMicOn} />
                    <span>{member.isSpeaking ? '発言中' : member.isMicOn ? 'ON' : 'OFF'}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="world-call-drawer-empty">
              {call.status === 'unavailable'
                ? '音声通話サーバーが未設定のため、参加メンバーは表示されません。'
                : '通話メンバーを読み込んでいます…'}
            </p>
          )}
          <p className="world-call-drawer-note">
            入室時はマイクOFFで開始します。機器がなくても聞くだけで参加できます。
          </p>
        </div>
      )}
    </section>
  );
}
