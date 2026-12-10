"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { notifyAuthChanged } from "../../shared/auth/events";

export function LogoutButton() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const unlockTimer = useRef<number | undefined>(undefined);
  const router = useRouter();
  useEffect(() => () => window.clearTimeout(unlockTimer.current), []);
  return <div>
    <button type="button" className="secondary-button" disabled={pending} aria-busy={pending} onClick={async () => {
      if (submitting.current) return;
      window.clearTimeout(unlockTimer.current);
      submitting.current = true;
      setPending(true); setError("");
      let succeeded = false;
      try {
        const response = await fetch("/api/auth/sign-out", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        if (!response.ok) throw new Error();
        succeeded = true;
        notifyAuthChanged();
        router.replace("/login"); router.refresh();
        unlockTimer.current = window.setTimeout(() => {
          submitting.current = false;
          setPending(false);
          setError("画面を移動できませんでした。ページを再読み込みしてください。");
        }, 4000);
      } catch { setError("ログアウトできませんでした。通信状態を確認してお試しください。"); }
      finally {
        if (!succeeded) {
          submitting.current = false;
          setPending(false);
        }
      }
    }}>{pending ? "ログアウト中…" : "ログアウト"}</button>
    {error && <p role="alert" className="form-alert">{error}</p>}
  </div>;
}
