"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { notifyAuthChanged } from "../../shared/auth/events";

export function LogoutButton() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const router = useRouter();
  return <div>
    <button type="button" className="secondary-button" disabled={pending} aria-busy={pending} onClick={async () => {
      if (submitting.current) return;
      submitting.current = true;
      setPending(true); setError("");
      let succeeded = false;
      try {
        const response = await fetch("/api/auth/sign-out", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        if (!response.ok) throw new Error();
        succeeded = true;
        notifyAuthChanged();
        router.replace("/login"); router.refresh();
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
