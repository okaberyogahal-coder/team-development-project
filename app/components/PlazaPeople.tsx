"use client";

import Link from 'next/link';
import {useCallback, useEffect, useId, useRef, useState, useSyncExternalStore} from 'react';
import {createPortal} from 'react-dom';
import {plazaHeartbeatMs, type PlazaPerson} from '../../shared/plaza-people';
import {accountDestinationHref} from '../../shared/account-navigation';
import {
  getNullPlazaSlot,
  getPlazaTopCenterNoticeSlot,
  subscribePlazaHudSlots,
} from './plaza-hud-slots';
import type {HighFiveControls} from './usePlazaWorld';

const highFiveFeedback = {
  unavailable: '今はこの相手とハイタッチできません。',
  busy: '少し待ってから誘ってください。',
  distance: '同じ高さで、相手から一歩ほど離れてください。',
  moving: '二人とも立ち止まってから誘ってください。',
  expired: 'ハイタッチの招待が時間切れになりました。',
  cancelled: 'ハイタッチの招待を取り消しました。',
};

export function PlazaPeople({ownerId, liveIds, kicked = false, selection, highFive, inRoom = false, onFocusCanvas}: {
  ownerId: string;
  highFive?: HighFiveControls;
  liveIds?: ReadonlySet<string> | null;
  kicked?: boolean;
  selection?: {id: string} | null;
  inRoom?: boolean;
  onFocusCanvas?: () => void;
}) {
  const titleId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const closeToCanvas = useRef(false);
  const presence = useRef<AbortController | null>(null);
  const request = useRef<AbortController | null>(null);
  const [people, setPeople] = useState<PlazaPerson[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [presenceError, setPresenceError] = useState('');
  const [requestMessage, setRequestMessage] = useState<{text: string; failed: boolean} | null>(null);
  const [sending, setSending] = useState(false);
  const noticeSlot = useSyncExternalStore(
    subscribePlazaHudSlots,
    getPlazaTopCenterNoticeSlot,
    getNullPlazaSlot,
  );
  const wsPresenceActive = liveIds != null;
  const available = liveIds ? people?.filter(person => liveIds.has(person.id)) : people;
  const selected = available?.find(person => person.id === selectedId);
  const waitingForProfile = !!selectedId && !!liveIds?.has(selectedId) && !presenceError;

  const refresh = useCallback(async () => {
    if (presence.current) return;
    const controller = new AbortController();
    presence.current = controller;
    try {
      const response = await fetch('/api/plaza/people', {
        method: 'POST',
        headers: {'X-Profile-Owner': ownerId},
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
      });
      if (!response.ok) throw new Error();
      const data = await response.json() as {people: PlazaPerson[]};
      if (controller.signal.aborted) return;
      setPeople(data.people);
      setPresenceError('');
    } catch {
      if (!controller.signal.aborted) setPresenceError('広場にいる人を読み込めませんでした。');
    } finally {
      if (presence.current === controller) presence.current = null;
    }
  }, [ownerId]);

  useEffect(() => {
    const initial = window.setTimeout(() => void refresh(), 0);
    return () => {
      window.clearTimeout(initial);
      presence.current?.abort();
      presence.current = null;
      request.current?.abort();
      request.current = null;
    };
  }, [refresh]);

  useEffect(() => {
    // Once the WebSocket maintains presence in batch on the server (or when this tab
    // has been kicked by a newer tab with 4409), avoid polling while the dialog is closed.
    if ((wsPresenceActive || kicked) && !dialogOpen) return;
    const poll = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const timer = window.setInterval(poll, plazaHeartbeatMs);
    document.addEventListener('visibilitychange', poll);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [refresh, wsPresenceActive, kicked, dialogOpen]);

  useEffect(() => {
    if (dialog.current?.open) title.current?.focus();
  }, [selectedId]);

  useEffect(() => {
    if (!selection) return;
    // An earlier roster request may have started before the selected peer joined.
    presence.current?.abort();
    presence.current = null;
    const timer = window.setTimeout(() => {
      setSelectedId(selection.id);
      setRequestMessage(null);
      if (!dialog.current?.open) dialog.current?.showModal();
      setDialogOpen(true);
      title.current?.focus();
      void refresh();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [selection, refresh]);

  function showPeople() {
    if (!dialog.current?.open) dialog.current?.showModal();
    setDialogOpen(true);
    title.current?.focus();
    void refresh();
  }

  function selectPerson(id: string | null) {
    setSelectedId(id);
    setRequestMessage(null);
  }

  async function sendRequest(person: PlazaPerson) {
    if (request.current || person.connectionStatus !== 'none') return;
    const controller = new AbortController();
    request.current = controller;
    setSending(true);
    setRequestMessage(null);
    try {
      const response = await fetch('/api/friends', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-Profile-Owner': ownerId},
        body: JSON.stringify({targetId: person.id}),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
      });
      const result = await response.json().catch(() => ({})) as {message?: string};
      if (controller.signal.aborted) return;
      if (response.ok) {
        setRequestMessage({text: result.message || 'フレンド申請を送りました。', failed: false});
        setPeople(previous => previous?.map(item => item.id === person.id
          ? {...item, connectionStatus: 'outgoing'} : item) ?? null);
      } else {
        setRequestMessage({text: result.message || '申請を送れませんでした。', failed: true});
      }
      presence.current?.abort();
      presence.current = null;
      void refresh();
    } catch {
      if (!controller.signal.aborted) setRequestMessage({text: '申請の結果を確認できませんでした。', failed: true});
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setSending(false);
      }
    }
  }

  const onlineCount = available?.length ?? null;
  const notice = highFive?.notice;
  const pending = notice?.type === 'high-five-pending' ? notice : null;
  const inRange = selected && highFive?.nearby.has(selected.id);
  function reply(accept: boolean) {
    if (!pending) return;
    highFive?.send({type: 'high-five-reply', inviteId: pending.inviteId, accept});
    if (accept && dialog.current?.open) {
      closeToCanvas.current = true;
      dialog.current.close();
    } else if (!dialogOpen) {
      onFocusCanvas?.();
    }
  }
  const prompt = notice && (
    <div className={`world-ws-toast world-ws-toast-info world-high-five${inRoom ? ' world-high-five-with-call' : ''}`} role="status">
      {pending && <>
        <span>{pending.nickname}さん{pending.incoming ? 'とハイタッチしますか？' : 'の返事を待っています…'}</span>
        {pending.incoming && <button type="button" onClick={() => reply(true)}>ハイタッチする</button>}
        <button type="button" className="high-five-cancel" onClick={() => reply(false)}>
          {pending.incoming ? '今回はやめる' : '取り消す'}
        </button>
      </>}
      {notice.type === 'high-five-end' && highFiveFeedback[notice.reason]}
    </div>
  );

  return (
    <>
      {!dialogOpen && prompt && (noticeSlot ? createPortal(prompt, noticeSlot) : prompt)}
      <button
        ref={trigger}
        className="world-people-trigger"
        type="button"
        aria-label="広場にいる人"
        aria-haspopup="dialog"
        onClick={showPeople}
      >
        <span>広場にいる人</span>
        {onlineCount !== null && (
          <span className="world-people-count" aria-hidden="true">{onlineCount}</span>
        )}
      </button>
      <dialog
        ref={dialog}
        className="world-people-dialog"
        aria-labelledby={titleId}
        onClick={event => {
          if (event.target === dialog.current) {
            closeToCanvas.current = true;
            dialog.current?.close();
          }
        }}
        onClose={() => {
          const returnToWorld = closeToCanvas.current;
          closeToCanvas.current = false;
          setDialogOpen(false);
          setSelectedId(null);
          setRequestMessage(null);
          if (returnToWorld && onFocusCanvas) {
            onFocusCanvas();
          } else {
            trigger.current?.focus();
          }
        }}
      >
        <header>
          <h2 id={titleId} ref={title} tabIndex={-1}>{selectedId ? 'プロフィール' : '広場にいる人'}</h2>
          <button
            type="button"
            className="world-dialog-close"
            onClick={event => {
              if (event.detail > 0) closeToCanvas.current = true;
              dialog.current?.close();
            }}
          >
            閉じる
          </button>
        </header>
        {dialogOpen && prompt}
        <div className="world-people-body">
          {presenceError && (
            <p className="world-people-feedback world-people-feedback-error" role="alert">
              {presenceError} <button type="button" onClick={refresh}>再読み込み</button>
            </p>
          )}
          {selectedId ? (
            <>
              <button type="button" className="world-people-back" disabled={sending} onClick={() => selectPerson(null)}>
                <span aria-hidden="true">←</span> 一覧へ戻る
              </button>
              {selected ? (
                <section className="world-people-profile" aria-label={selected.nickname + 'さんのプロフィール'}>
                  <div className="world-people-profile-head">
                    <span className="world-people-avatar" aria-hidden="true">{selected.nickname.slice(0, 1)}</span>
                    <div>
                      <h3>{selected.nickname}</h3>
                      {selected.ageBadge && <p className="world-people-age">{selected.ageBadge}</p>}
                    </div>
                  </div>
                  <dl>
                    <div className="world-people-dl-row">
                      <dt>教えられること</dt>
                      <dd>{selected.teaches.join('・') || '未設定'}</dd>
                    </div>
                    <div className="world-people-dl-row">
                      <dt>学びたいこと</dt>
                      <dd>{selected.wantsToLearn.join('・') || '未設定'}</dd>
                    </div>
                  </dl>
                  <div className="world-people-profile-action">
                    {selected.connectionStatus === 'none' && (
                      <button
                        className="world-people-primary"
                        type="button"
                        disabled={sending || !!presenceError}
                        onClick={() => sendRequest(selected)}
                      >
                        {sending ? '送信中…' : 'フレンド申請を送る'}
                      </button>
                    )}
                    {selected.connectionStatus === 'outgoing' && (
                      <p className="world-people-badge world-people-badge-outgoing">申請済み</p>
                    )}
                    {selected.connectionStatus === 'incoming' && (
                      <Link className="world-people-link-btn" href={accountDestinationHref('friend-requests')}>
                        届いた申請を確認する
                      </Link>
                    )}
                    {selected.connectionStatus === 'friend' && (
                      <>
                        <p className="world-people-badge world-people-badge-friend">フレンド</p>
                        {liveIds && highFive && !pending && (
                          <div className="world-high-five-action">
                            <button type="button" className="world-people-primary" disabled={!inRange}
                              onClick={() => {
                                highFive.send({type: 'high-five-invite', targetId: selected.id});
                                closeToCanvas.current = true;
                                dialog.current?.close();
                              }}>
                              ハイタッチに誘う
                            </button>
                            {!inRange && <p>二人とも立ったまま、0.5〜1.6mほどの距離で止まってください。</p>}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </section>
              ) : waitingForProfile ? (
                <div className="sk-inline-profile" role="status" aria-busy="true">
                  <span className="sr-only">プロフィールを読み込み中…</span>
                  <div className="sk-row" aria-hidden="true">
                    <span className="sk-bone is-circle" style={{width: 44, height: 44}} />
                    <div className="sk-col" style={{gap: 6}}>
                      <span className="sk-bone" style={{width: 120, height: 18}} />
                      <span className="sk-bone is-pill" style={{width: 74, height: 14}} />
                    </div>
                  </div>
                  <div className="sk-chips" aria-hidden="true">
                    <span className="sk-bone is-pill" style={{width: 68, height: 26}} />
                    <span className="sk-bone is-pill" style={{width: 84, height: 26}} />
                    <span className="sk-bone is-pill" style={{width: 72, height: 26}} />
                  </div>
                  <span className="sk-bone is-accent" style={{width: '100%', height: 40}} aria-hidden="true" />
                </div>
              ) : (
                <p className="world-people-empty" role="status">この利用者は広場から退出しました。</p>
              )}
              {requestMessage && (
                <p
                  className={`world-people-feedback ${requestMessage.failed ? 'world-people-feedback-error' : 'world-people-feedback-ok'}`}
                  role={requestMessage.failed ? 'alert' : 'status'}
                >
                  {requestMessage.text}
                </p>
              )}
            </>
          ) : (
            <>
              {!people && !presenceError && (
                <ul className="sk-inline-list" role="status" aria-busy="true">
                  <span className="sr-only">広場の参加者を読み込み中…</span>
                  {[0, 1, 2].map(idx => (
                    <li key={idx} className="sk-inline-person" aria-hidden="true">
                      <span className="sk-bone is-circle" style={{width: 32, height: 32}} />
                      <span className="sk-bone" style={{flex: 1, height: 16}} />
                      <span className="sk-bone is-pill" style={{width: 24, height: 16}} />
                    </li>
                  ))}
                </ul>
              )}
              {available?.length === 0 && !presenceError && (
                <p className="world-people-empty">いまはほかの利用者がいません。</p>
              )}
              {!!available?.length && (
                <ul>
                  {available.map(person => (
                    <li key={person.id}>
                      <button type="button" className="world-people-item" onClick={() => selectPerson(person.id)}>
                        <span className="world-people-avatar" aria-hidden="true">{person.nickname.slice(0, 1)}</span>
                        <span className="world-people-item-name">{person.nickname}</span>
                        <span className="world-people-item-arrow" aria-hidden="true">→</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
