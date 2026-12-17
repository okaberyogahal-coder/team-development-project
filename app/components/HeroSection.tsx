import { Icon } from "./Icon";
import { HeroSkyMoodPill } from "./cinematic/HeroSkyMoodPill";
import { TutorialTriggerButton } from "./tutorial/TutorialTriggerButton";
import { TUTORIAL_CHAPTERS } from "../../shared/tutorial-story";
import Image from "next/image";
import Link from "next/link";

export function HeroSection({authenticated}: {authenticated: boolean}) {
  return (
    <section id="about" className="home-hero" data-scroll-reveal>
      <div className="home-hero-sky-stage" aria-hidden="true">
        <div className="home-hero-orb" />
        <div className="home-hero-rays" />
        <div className="home-hero-cloud home-hero-cloud-a" />
        <div className="home-hero-cloud home-hero-cloud-b" />
        <div className="home-hero-horizon" />
      </div>
      <div className="home-hero-confetti" aria-hidden="true"><span><Icon name="spark" /></span><span><Icon name="starburst-blue" /></span><span>●</span></div>
      <div className="home-container home-hero-grid">
        <div className="home-hero-copy">
          <div className="home-hero-eyebrow-row">
            <p className="home-sticker">毎日に、あたらしいワクワクを。</p>
            <HeroSkyMoodPill />
          </div>
          <h1>いくつになっても、<br /><span className="home-marker">「はじめて」は</span><br />おもしろい。</h1>
          <p className="home-hero-description">あなたの得意が、誰かのきっかけに。<br />誰かとの出会いが、次の一歩に。<br /><strong>世代をこえて学び合う、ミライフ。</strong></p>
          <div className="home-hero-actions">
            <Link className="home-button home-button-blue" href={authenticated ? "/plaza" : "/signup"}>{authenticated ? "広場に入る" : "アカウントを作成"}</Link>
            <Link className="home-hero-more" href={authenticated ? "/account" : "/plaza"}>{authenticated ? "マイページへ" : "広場を体験"} <span aria-hidden="true">→</span></Link>
          </div>
          <div className="tutorial-hero-row">
            <TutorialTriggerButton label={`はるさんの物語で体験（全${TUTORIAL_CHAPTERS.length}ステップ）`} />
          </div>
          <p className="home-fine-print">18歳以上の方が対象です · PCブラウザー推奨</p>
        </div>
        <div className="home-hero-art">
          <div className="home-picture-frame"><Image src="/images/milife-world.jpg" alt="未来の街で若者とシニアがパソコンや園芸を通して学び合う、ミライフの世界" width={800} height={450} sizes="(min-width: 1024px) 56vw, 94vw" priority /></div>
          <span className="home-art-sticker">誰もが先生。<br /><strong>誰もが生徒！</strong></span>
          <div className="home-hero-tags" aria-label="ミライフの楽しみ方"><span><Icon name="open-book" /> 学んで</span><span><Icon name="sprout" /> 教えて</span><span><Icon name="chat" /> つながろう</span></div>
          <p className="home-art-caption">2127年の学び合いを描く、未来創造展の作品です。</p>
        </div>
      </div>
      <div className="home-ribbon"><p><span>学ぶって、たのしい。</span><b aria-hidden="true"><Icon name="spark-pink" /></b><span>教えるって、うれしい。</span><b aria-hidden="true"><Icon name="spark-pink" /></b><span>つながるって、おもしろい。</span></p></div>
    </section>
  );
}
