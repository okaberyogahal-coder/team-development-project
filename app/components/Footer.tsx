import Link from "next/link";
import { Icon } from "./Icon";
import { Logo } from "./Logo";

export function Footer({authenticated}: {authenticated: boolean}) {
  const primary = authenticated ? {href: "/plaza", label: "広場に入る"} : {href: "/signup", label: "アカウントを作成"};
  const account = authenticated ? {href: "/account", label: "マイページへ"} : {href: "/login", label: "ログイン"};
  return (
    <footer className="home-footer">
      <div className="home-container">
        <div className="home-closing" data-scroll-reveal><span className="home-closing-spark" aria-hidden="true"><Icon name="starburst-pink" /></span><p className="home-sticker home-sticker-white">さあ、あなたの番！</p><h2>次の「好き」、<br /><span className="home-marker">いっしょに見つけよう。</span></h2><p>いつからでも、何度でも。あなたの一歩を、ミライフで。</p><div className="home-closing-actions"><Link className="home-button home-button-blue" href={primary.href}>{primary.label} <span aria-hidden="true">→</span></Link><Link className="home-button home-button-white" href={account.href}>{account.label} <span aria-hidden="true">↗</span></Link></div><p className="home-fine-print">18歳以上の方が対象です。</p></div>
        <div className="home-footer-bottom"><Logo /><p>世代をこえて、何歳からでも学び合える未来へ。</p><nav aria-label="フッターメニュー"><Link href="/">ミライフとは</Link><Link href={primary.href}>{authenticated ? primary.label : "新規登録"}</Link><Link href={account.href}>{account.label}</Link></nav></div>
        <p className="home-footer-caption">ME LIFE · 2127年の学び合いを描く、未来創造展の作品です。</p>
      </div>
    </footer>
  );
}
