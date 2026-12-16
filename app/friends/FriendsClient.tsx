"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Logo } from "../components/Logo";
import { accountFlowHref } from "../../shared/account-navigation";

type FriendProfile = { id: string; nickname: string };
type FriendCandidate = FriendProfile & { connectionStatus: "none" | "friend" | "incoming" | "outgoing" };
type FriendData = {
  friends: FriendProfile[];
  incoming: Array<FriendProfile & { createdAt: string }>;
  outgoing: Array<FriendProfile & { createdAt: string }>;
  matches: FriendCandidate[];
};

export function FriendsClient({
  ownerId,
  nickname,
  initialData,
  apiPath = "/api/friends",
  demoMode = false,
  focusIncoming = false,
}: {
  ownerId?: string;
  nickname: string;
  initialData: FriendData;
  apiPath?: string;
  demoMode?: boolean;
  focusIncoming?: boolean;
}) {
  const [data, setData] = useState<FriendData>(initialData);
  const [searchText, setSearchText] = useState("");
  const [searchNickname, setSearchNickname] = useState("");
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState("");
  const [needsLogin, setNeedsLogin] = useState(false);
  const [needsReload, setNeedsReload] = useState(false);
  const [notice, setNotice] = useState("");
  const busy = loading || mutating;
  const busyRef = useRef(false);
  const minLength = demoMode ? 2 : 1;
  const maxLength = demoMode ? 40 : 20;
  const incomingHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (focusIncoming) incomingHeading.current?.focus();
  }, [focusIncoming]);

  const fetchFriendData = useCallback(async (query: string) => {
    const suffix = query ? `?nickname=${encodeURIComponent(query)}` : "";
    const response = await fetch(`${apiPath}${suffix}`, { cache: "no-store" });
    const result = await response.json().catch(() => null) as (FriendData & { message?: string }) | null;
    if (!response.ok || !result) {
      return { ok: false as const, status: response.status, message: result?.message || "フレンド情報を読み込めませんでした。" };
    }
    return { ok: true as const, data: result };
  }, [apiPath]);

  const loadData = useCallback(async (query = "", options?: { fallbackWithoutSearch?: boolean; preserveNotice?: boolean; preserveError?: boolean }) => {
    setLoading(true);
    if (!options?.preserveError) setError("");
    setNeedsLogin(false);
    setNeedsReload(false);
    try {
      let attempt = await fetchFriendData(query);
      let appliedQuery = query;
      if (!attempt.ok && query && options?.fallbackWithoutSearch) {
        const fallback = await fetchFriendData("");
        if (fallback.ok) {
          attempt = fallback;
          appliedQuery = "";
        }
      }
      if (!attempt.ok) {
        if (!options?.preserveNotice) setNotice("");
        if (attempt.status === 401) setNeedsLogin(true);
        else setNeedsReload(true);
        if (!options?.preserveError) setError(attempt.message);
        return;
      }
      setData(attempt.data);
      setSearchNickname(appliedQuery);
    } catch {
      if (!options?.preserveNotice) setNotice("");
      setNeedsReload(true);
      if (!options?.preserveError) setError("フレンド情報を読み込めませんでした。");
    } finally {
      setLoading(false);
    }
  }, [fetchFriendData]);

  useEffect(() => {
    if (demoMode) return;
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel("melife-auth");
      channel.addEventListener("message", event => {
        if (event.data === "changed") {
          setNeedsReload(true);
          setError("ログイン状態が変わりました。画面を開き直してください。");
        }
      });
    } catch { /* BroadcastChannel optional */ }
    return () => channel?.close();
  }, [demoMode]);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current || busy) return;
    const query = searchText.trim();
    if (query.length < minLength || query.length > maxLength) {
      setError(`ニックネームは${minLength}〜${maxLength}文字で入力してください。`);
      setNotice("");
      return;
    }
    busyRef.current = true;
    setNotice("");
    try {
      await loadData(query);
    } finally {
      busyRef.current = false;
    }
  }

  async function mutate(method: "POST" | "PATCH" | "DELETE", body: object) {
    if (busyRef.current || busy) return;
    busyRef.current = true;
    setMutating(true);
    setError("");
    setNeedsLogin(false);
    setNeedsReload(false);
    setNotice("");
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (ownerId && !demoMode) headers["X-Profile-Owner"] = ownerId;
      const response = await fetch(apiPath, {
        method,
        headers,
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) {
        if (response.status === 401) setNeedsLogin(true);
        if (response.status === 409) {
          setError(result.message || "状態が更新されました。最新の一覧を読み込みます。");
          await loadData(searchNickname, { fallbackWithoutSearch: true, preserveError: true });
          return;
        }
        throw new Error(result.message || "処理できませんでした。");
      }
      setNotice(result.message || "更新しました。");
      await loadData(searchNickname, { fallbackWithoutSearch: true, preserveNotice: true });
    } catch (caught) {
      setNotice("");
      setError(caught instanceof Error ? caught.message : "処理できませんでした。");
    } finally {
      busyRef.current = false;
      setMutating(false);
    }
  }

  return (
    <div className="friends-page">
      <header className="friends-header">
        <Logo priority />
        <span className="friends-header-caption">世代をこえて、つながろう。</span>
        <nav className="friends-header-nav" aria-label="ページ移動">
          {!demoMode && (
            <>
              <Link className="friends-nav-link" href="/materials">教材を探す</Link>
              <Link className="friends-nav-link" href="/ai-navi">AI未来ナビ</Link>
            </>
          )}
          <Link className="friends-back-link" href={demoMode ? "/ai-navi" : "/account"}>{demoMode ? "← AIナビ体験へ" : "← マイページへ"}</Link>
        </nav>
      </header>
      <main className="friends-content">
        <div className="friends-heading">
          <div>
            <p className="friends-eyebrow">{demoMode ? "MOCK COMMUNITY" : "MY COMMUNITY"}</p>
            <h1>{nickname}さんのフレンド{demoMode && "（モック）"}</h1>
            <p>{demoMode ? "架空のテストアカウント同士で、申請や承認を試せます。" : "新しいつながりを見つけて、いっしょに楽しみましょう。"}</p>
          </div>
          <Link className="friends-world-link" href={demoMode ? "/ai-navi" : "/plaza"}>{demoMode ? "AIナビ体験へ" : "広場に入る"} <span aria-hidden="true">↗</span></Link>
        </div>

        {notice && <p className="friends-feedback friends-feedback-success" role="status">{notice}</p>}
        {error && <p className="friends-feedback friends-feedback-error" role="alert">
          {error}
          {needsLogin && !demoMode && <> <Link href={accountFlowHref("/login", "friends")}>ログインする</Link></>}
          {needsReload && <> <button type="button" className="friends-text-button" onClick={() => window.location.reload()}>画面を再読み込み</button></>}
        </p>}

        <section className="friends-search-card" aria-labelledby="friends-search-title">
          <div className="friends-section-heading">
            <span className="friends-section-number" aria-hidden="true">01</span>
            <div><h2 id="friends-search-title">フレンドを探す</h2><p id="friends-search-hint">ニックネームを完全一致で検索できます。</p></div>
          </div>
          <form className="friends-search-form" onSubmit={search}>
            <label htmlFor="friend-nickname">相手のニックネーム</label>
            <div className="friends-search-controls">
              <input
                id="friend-nickname"
                name="nickname"
                value={searchText}
                onChange={event => setSearchText(event.target.value)}
                type="search"
                enterKeyHint="search"
                autoComplete="off"
                aria-describedby="friends-search-hint"
                placeholder="ニックネームを入力"
              />
              <button type="submit" disabled={busy}>検索する</button>
            </div>
          </form>
          {searchNickname && (
            <div className="friends-results" aria-live="polite">
              <h3>「{searchNickname}」の検索結果</h3>
              {data.matches.length === 0
                ? <p className="friends-empty">該当する利用者はいませんでした。ニックネームをご確認ください。</p>
                : <ul>{data.matches.map(candidate => (
                  <li className="friends-person" key={candidate.id}>
                    <span className="friends-avatar" aria-hidden="true">{candidate.nickname.slice(0, 1)}</span>
                    <strong>{candidate.nickname}</strong>
                    {candidate.connectionStatus === "none" && <button type="button" onClick={() => void mutate("POST", { targetId: candidate.id })} disabled={busy}>申請する</button>}
                    {candidate.connectionStatus === "friend" && <span className="friends-state">フレンド</span>}
                    {candidate.connectionStatus === "incoming" && <span className="friends-state">申請が届いています</span>}
                    {candidate.connectionStatus === "outgoing" && <span className="friends-state">申請中</span>}
                  </li>
                ))}</ul>}
            </div>
          )}
        </section>

        <div className="friends-lists">
          <section className="friends-list-card" aria-labelledby="incoming-title">
            <div className="friends-section-heading">
              <span className="friends-section-number friends-number-pink" aria-hidden="true">02</span>
              <div><h2 id="incoming-title" ref={incomingHeading} tabIndex={-1}>届いている申請</h2><p>フレンドになりたい人からの申請です。</p></div>
              {data.incoming.length > 0 && <span className="friends-count friends-count-pink">{data.incoming.length}</span>}
            </div>
            {data.incoming.length === 0
              ? (loading ? (
                <ul className="sk-inline-list" role="status" aria-label="届いている申請を読み込み中">
                  {[0, 1].map(idx => (
                    <li key={idx} className="sk-inline-person" aria-hidden="true">
                      <span className="sk-bone is-circle" style={{width: 34, height: 34}} />
                      <span className="sk-bone" style={{flex: 1, height: 16}} />
                      <span className="sk-bone is-pill is-accent" style={{width: 54, height: 28}} />
                    </li>
                  ))}
                </ul>
              ) : <p className="friends-empty">届いている申請はありません。</p>)
              : <ul>{data.incoming.map(person => (
                <li className="friends-person" key={person.id}>
                  <span className="friends-avatar friends-avatar-pink" aria-hidden="true">{person.nickname.slice(0, 1)}</span>
                  <strong>{person.nickname}</strong>
                  <div className="friends-person-actions">
                    <button type="button" className="friends-accept" onClick={() => void mutate("PATCH", { action: "accept", targetId: person.id })} disabled={busy}>承認</button>
                    <button type="button" className="friends-text-button" onClick={() => void mutate("PATCH", { action: "decline", targetId: person.id })} disabled={busy}>見送る</button>
                  </div>
                </li>
              ))}</ul>}
          </section>

          <section className="friends-list-card" aria-labelledby="outgoing-title">
            <div className="friends-section-heading">
              <span className="friends-section-number friends-number-green" aria-hidden="true">03</span>
              <div><h2 id="outgoing-title">送った申請</h2><p>承認されるとフレンドになります。</p></div>
              {data.outgoing.length > 0 && <span className="friends-count friends-count-green">{data.outgoing.length}</span>}
            </div>
            {data.outgoing.length === 0
              ? (loading ? (
                <ul className="sk-inline-list" role="status" aria-label="送った申請を読み込み中">
                  {[0, 1].map(idx => (
                    <li key={idx} className="sk-inline-person" aria-hidden="true">
                      <span className="sk-bone is-circle" style={{width: 34, height: 34}} />
                      <span className="sk-bone" style={{flex: 1, height: 16}} />
                      <span className="sk-bone is-pill" style={{width: 68, height: 28}} />
                    </li>
                  ))}
                </ul>
              ) : <p className="friends-empty">送っている申請はありません。</p>)
              : <ul>{data.outgoing.map(person => (
                <li className="friends-person" key={person.id}>
                  <span className="friends-avatar friends-avatar-green" aria-hidden="true">{person.nickname.slice(0, 1)}</span>
                  <strong>{person.nickname}</strong>
                  <button type="button" className="friends-text-button" onClick={() => void mutate("DELETE", { targetId: person.id })} disabled={busy}>取り消す</button>
                </li>
              ))}</ul>}
          </section>

          <section className="friends-list-card friends-current-list" aria-labelledby="friends-list-title">
            <div className="friends-section-heading">
              <span className="friends-section-number" aria-hidden="true">04</span>
              <div><h2 id="friends-list-title">フレンド</h2><p>つながっているフレンドです。</p></div>
              <span className="friends-count">{data.friends.length}</span>
            </div>
            {data.friends.length === 0
              ? (loading ? (
                <ul className="sk-inline-list" role="status" aria-label="フレンドを読み込み中">
                  {[0, 1, 2].map(idx => (
                    <li key={idx} className="sk-inline-person" aria-hidden="true">
                      <span className="sk-bone is-circle" style={{width: 34, height: 34}} />
                      <span className="sk-bone" style={{flex: 1, height: 16}} />
                      <span className="sk-bone is-pill" style={{width: 78, height: 28}} />
                    </li>
                  ))}
                </ul>
              ) : <p className="friends-empty">まだフレンドはいません。ニックネームで探してみましょう。</p>)
              : <ul>{data.friends.map(person => (
                <li className="friends-person" key={person.id}>
                  <span className="friends-avatar" aria-hidden="true">{person.nickname.slice(0, 1)}</span>
                  <strong>{person.nickname}</strong>
                  <button type="button" className="friends-text-button" onClick={() => {
                    if (window.confirm(`${person.nickname}さんとのフレンドを解除しますか？`)) {
                      void mutate("DELETE", { targetId: person.id });
                    }
                  }} disabled={busy}>フレンド解除</button>
                </li>
              ))}</ul>}
          </section>
        </div>
      </main>
      <footer className="friends-footer"><span>ME LIFE</span> 小さな一歩が、未来を変える。</footer>
    </div>
  );
}
