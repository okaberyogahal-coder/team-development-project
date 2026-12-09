"use client";
import Link from "next/link";
import { Icon } from "./Icon";
import { useRef, useState } from "react";
import { PasswordField } from "./PasswordField";
import { AUTH_AVATARS, AuthInputError, MIN_PASSWORD_LENGTH, normalizeEmail } from "../../shared/auth/validation";
import { notifyAuthChanged } from "../../shared/auth/events";

const steps = ["アカウント", "プロフィール", "完了"];
const defaultAvatar = AUTH_AVATARS[0];

export function SignupForm({ destinationHref, destinationLabel, loginHref, registeredLoginHref }: {
  destinationHref: string;
  destinationLabel: string;
  loginHref: string;
  registeredLoginHref: string;
}) {
  const [step, setStep] = useState(0);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [adult, setAdult] = useState(false);
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [nickname, setNickname] = useState("");
  const [gender,setGender]=useState('');
  const [age,setAge]=useState('');
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const submitting = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  function move(next: number) {
    setError("");
    setStep(next);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.closest(".auth-panel")?.querySelector(".signup-fields")?.scrollTo({ top: 0, behavior: "instant" });
      if (!window.matchMedia("(min-width: 1024px)").matches) {
        heading.current?.scrollIntoView({ block: "start", behavior: "instant" });
      }
    });
  }

  return (
    <div className={`auth-form-screen signup-screen signup-step-${step + 1}`}>
      <ol aria-label="登録の進み具合" className="auth-steps">
        {steps.map((label, index) => (
          <li key={label} aria-current={index === step ? "step" : undefined} className={`auth-step ${index < step ? "complete" : ""} ${index === step ? "current" : ""}`}>
            <span>{index < step ? <Icon name="check" /> : index + 1}</span><p>{label}</p>
          </li>
        ))}
      </ol>
      <div className="auth-form-title">
        <div className="auth-title-kicker"><span className="auth-mini-star" aria-hidden="true"><Icon name="spark" /></span> はじめよう、あたらしい毎日 <span className="auth-step-count">{step + 1} / {steps.length}</span></div>
        <h1 ref={heading} tabIndex={-1} className="form-heading">{["アカウントを作成", "プロフィールを登録", "ミライフへようこそ！"][step]}</h1>
        {step === 1 && <p className="auth-form-description">広場で使うニックネームとプロフィールを登録します。</p>}
      </div>
      {step === 2 ? (
        <div className="auth-complete">
          <div className="auth-complete-avatar"><span aria-hidden="true"><Icon name={defaultAvatar} /></span><span className="auth-complete-star" aria-hidden="true"><Icon name="spark-pink" /></span></div>
          <p className="auth-complete-name">{nickname}さん、はじめの一歩、おめでとう！</p>
          <p className="auth-demo-note" role="status">アカウントを作成しました。</p>
          <Link href={signedIn ? destinationHref : registeredLoginHref} className="primary-button">{signedIn ? destinationLabel : "ログインして続ける"} <span aria-hidden="true">→</span></Link>
          {signedIn && destinationHref === "/plaza" && <Link href="/avatar?next=plaza" className="auth-text-link">先にアバターを編集する</Link>}
        </div>
      ) : (
        <>
          <p className="auth-demo-note">登録内容はこの開発環境のDBに保存されます。</p>
          <form className="signup-form" aria-busy={pending} aria-describedby={error ? "signup-error" : undefined} onSubmit={async event => {
            event.preventDefault();
            if (submitting.current) return;
            if (step === 0) {
              try {
                normalizeEmail(email);
              } catch (caught) {
                setError(caught instanceof AuthInputError ? caught.message : "メールアドレスの形式を確認してください。");
                return;
              }
              if (password !== confirmation) { setError("パスワードが一致しません。もう一度確認してください。"); return; }
              if (!adult || !terms || !privacy) { setError("年齢確認と各同意を確認してください。"); return; }
              move(1);
              return;
            }
            if (step === 1 && !nickname.trim()) { setError("ニックネームを入力してください。"); return; }
            setError("");
            submitting.current = true;
            setPending(true);
            try {
              const response = await fetch("/api/account/signup", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password, confirmation, adult, terms, privacy, nickname, avatar: defaultAvatar, gender, age: Number(age),
                  interests: [], wantsToLearn: [], teaches: [], strengths: "", goal: "" }),
              });
              const data = await response.json();
              if (!response.ok) { setError(data.message || "登録できませんでした。"); return; }
              setSignedIn(data.signedIn === true);
              notifyAuthChanged();
              setPassword(""); setConfirmation("");
              move(2);
            } catch { setError("接続できませんでした。入力内容を残したまま、もう一度お試しください。"); }
            finally {
              submitting.current = false;
              setPending(false);
            }
          }}>
            <div className="signup-fields">
              {step === 0 && <div className="auth-account-fields">
                <div className="form-field"><label htmlFor="signup-email">メールアドレス <span className="auth-required">必須</span></label><input id="signup-email" aria-label="メールアドレス" type="email" autoComplete="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} placeholder="例：hello@example.com" /></div>
                <div className="auth-field-pair">
                  <PasswordField label="パスワード" id="signup-password" value={password} onChange={setPassword} minLength={MIN_PASSWORD_LENGTH} describedBy="signup-password-hint" />
                  <PasswordField label="パスワード（確認）" id="signup-confirmation" value={confirmation} onChange={setConfirmation} minLength={MIN_PASSWORD_LENGTH} describedBy="signup-password-hint" invalid={Boolean(error) && password !== confirmation} />
                </div>
                <p className="auth-field-hint" id="signup-password-hint">パスワードは12〜128文字で入力してください。</p>
                <fieldset className="auth-consents">
                  <legend className="sr-only">年齢確認と規約への同意</legend>
                  <label className="check-label"><input type="checkbox" required checked={adult} onChange={event => setAdult(event.target.checked)} /><span>18歳以上です</span><span className="auth-required">必須</span></label>
                  <div className="auth-consent-pair">
                    <label className="check-label"><input type="checkbox" required checked={terms} onChange={event => setTerms(event.target.checked)} /><span>開発版の利用条件を確認しました</span></label>
                    <label className="check-label"><input type="checkbox" required checked={privacy} onChange={event => setPrivacy(event.target.checked)} /><span>アカウント情報の保存に同意します</span></label>
                  </div>
                  <details className="auth-disclosure"><summary>開発版の利用条件・保存する情報</summary><p>現在は18歳以上の方による開発検証向けです。未成年の利用条件は検討中です。メール確認・パスワード再設定は準備中です。メール、パスワードのハッシュ、プロフィール、学びの設定、同意記録、ログインセッションを保存します。入力した目標や履歴を他の利用者に公開しません。公開運用前に正式な規約とプライバシーポリシーを整備します。</p></details>
                </fieldset>
              </div>}
              {step === 1 && <div className="auth-profile-fields">
                <div className="form-field"><label htmlFor="nickname">ニックネーム <span className="auth-required">必須</span></label><input id="nickname" aria-label="ニックネーム" required maxLength={20} value={nickname} onChange={event => setNickname(event.target.value)} placeholder="広場で呼ばれたい名前（20文字以内）" autoComplete="nickname" /></div>
                <div className="form-field"><label htmlFor="signup-gender">性別（必須）</label><select id="signup-gender" required value={gender} onChange={event=>setGender(event.target.value)}><option value="">選択してください</option><option value="male">男性</option><option value="female">女性</option></select></div>
                <div className="form-field"><label htmlFor="signup-age">年齢（必須・本人のみ）</label><input id="signup-age" type="number" required min={18} max={130} step={1} value={age} onChange={event=>setAge(event.target.value)}/><p className="auth-field-hint">プロフィールには年齢バッジを表示します。実年齢は公開しません。</p></div>
              </div>}
            </div>
            <footer className="auth-form-footer">
              <div className="auth-error-slot">{error && <p id="signup-error" role="alert" className="form-alert">{error}</p>}</div>
              <div className="auth-actions">{step > 0 && <button type="button" className="auth-back-button" disabled={pending} onClick={() => move(0)}><span aria-hidden="true">←</span> 戻る</button>}<button type="submit" className="primary-button" disabled={pending}>{pending ? "登録中…" : step === 1 ? "アカウントを作成" : "次へ"}<span aria-hidden="true">→</span></button></div>
              <p className="auth-switch-link">すでにアカウントをお持ちの方は <Link href={loginHref}>ログイン</Link></p>
            </footer>
          </form>
        </>
      )}
    </div>
  );
}
