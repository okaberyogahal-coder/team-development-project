"use client";

import Link from 'next/link';
import {useCallback, useEffect, useId, useRef, useState} from 'react';
import {plazaHeartbeatMs, type PlazaPerson} from '../../shared/plaza-people';
import {accountDestinationHref} from '../../shared/account-navigation';

export function PlazaPeople({ownerId, liveIds, kicked = false, selection}: {
  ownerId: string;
  liveIds?: ReadonlySet<string> | null;
  kicked?: boolean;
  selection?: {id: string} | null;
}) {
  const titleId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const presence = useRef<AbortController | null>(null);
  const request = useRef<AbortController | null>(null);
  const [people, setPeople] = useState<PlazaPerson[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [presenceError, setPresenceError] = useState('');
  const [requestMessage, setRequestMessage] = useState<{text: string; failed: boolean} | null>(null);
  const [sending, setSending] = useState(false);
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

  return (
    <>
      <button ref={trigger} className="world-people-trigger" type="button" aria-haspopup="dialog" onClick={showPeople}>
        広場にいる人
      </button>
      <dialog
        ref={dialog}
        className="world-people-dialog"
        aria-labelledby={titleId}
        onClose={() => {
          setDialogOpen(false);
          setSelectedId(null);
          setRequestMessage(null);
          trigger.current?.focus();
        }}
      >
        <header>
          <h2 id={titleId} ref={title} tabIndex={-1}>{selectedId ? 'プロフィール' : '広場にいる人'}</h2>
          <button type="button" onClick={() => dialog.current?.close()}>閉じる</button>
        </header>
        {presenceError && <p role="alert">{presenceError} <button type="button" onClick={refresh}>再読み込み</button></p>}
        {selectedId ? <>
          <button type="button" disabled={sending} onClick={() => selectPerson(null)}>一覧へ戻る</button>
          {selected ? <section aria-label={selected.nickname + 'さんのプロフィール'}>
            <h3>{selected.nickname}</h3>
            {selected.ageBadge && <p>{selected.ageBadge}</p>}
            <dl>
              <dt>教えられること</dt><dd>{selected.teaches.join('・') || '未設定'}</dd>
              <dt>学びたいこと</dt><dd>{selected.wantsToLearn.join('・') || '未設定'}</dd>
            </dl>
            {selected.connectionStatus === 'none' &&
              <button className="world-people-primary" type="button" disabled={sending || !!presenceError} onClick={() => sendRequest(selected)}>
                {sending ? '送信中…' : 'フレンド申請を送る'}
              </button>}
            {selected.connectionStatus === 'outgoing' && <p>申請済み</p>}
            {selected.connectionStatus === 'incoming' && <Link href={accountDestinationHref('friend-requests')}>届いた申請を確認する</Link>}
            {selected.connectionStatus === 'friend' && <p>フレンド</p>}
          </section> : waitingForProfile ? <p role="status">プロフィールを読み込み中…</p>
            : <p role="status">この利用者は広場から退出しました。</p>}
          {requestMessage && <p role={requestMessage.failed ? 'alert' : 'status'}>{requestMessage.text}</p>}
        </> : <>
          {!people && !presenceError && <p role="status">読み込み中…</p>}
          {available?.length === 0 && !presenceError && <p>いまはほかの利用者がいません。</p>}
          {!!available?.length && <ul>
            {available.map(person => <li key={person.id}>
              <button type="button" onClick={() => selectPerson(person.id)}>{person.nickname}</button>
            </li>)}
          </ul>}
        </>}
      </dialog>
    </>
  );
}
