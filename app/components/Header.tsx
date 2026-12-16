import Link from "next/link";
import { HomeTopLink } from "./HomeTopLink";
import { Logo } from "./Logo";
import { MobileMenu } from "./MobileMenu";
import { homeNavItems } from "./home-nav";
import { TutorialTriggerButton } from "./tutorial/TutorialTriggerButton";

export function Header({authenticated}: {authenticated: boolean}) {
  return (
    <header className="home-header">
      <div className="home-header-inner">
        <Logo priority />
        <nav aria-label="メインメニュー">{homeNavItems.map(item => item.href.startsWith("#") ? <a href={item.href} key={item.href}>{item.label}</a> : <HomeTopLink href={item.href} key={item.href}>{item.label}</HomeTopLink>)}</nav>
        <div className="home-header-actions">
          <TutorialTriggerButton label="体験ガイド" className="tutorial-header-btn" />
          <Link className="home-login-link" href={authenticated ? "/account" : "/login"}>{authenticated ? "マイページ" : "ログイン"}</Link>
          <Link className="home-button home-button-blue home-button-small" href="/plaza">広場に入る</Link>
          <MobileMenu authenticated={authenticated} />
        </div>
      </div>
    </header>
  );
}
