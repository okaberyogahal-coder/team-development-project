import Link from "next/link";
import { Icon } from "./Icon";
import { aiSuggestions } from "../data/home";

export function AiNaviSection() {
  return (
    <section className="home-section home-navi" id="ai-navi" data-scroll-reveal>
      <div className="home-container home-navi-board">
        <div className="home-navi-copy"><p className="home-sticker">迷ったときは、いっしょに考えよう。</p><div className="home-navi-character" aria-hidden="true"><Icon name="spark" /><span><Icon name="smile" /></span><Icon name="spark" /></div><h2>次の「やってみたい」を、<br /><span className="home-marker">未来ナビと。</span></h2><p>興味のあることや学習履歴から、次の一歩を提案します。</p><Link className="home-button home-button-blue home-navi-cta" href="/ai-navi">未来ナビを開く <span aria-hidden="true">→</span></Link></div>
        <div className="home-navi-conversation"><div className="home-navi-message"><p className="home-eyebrow">AI 未来ナビ</p><p>あなたの「好き」から、<br /><strong>新しい可能性が見つかるかも！</strong></p></div><ul>{aiSuggestions.map((suggestion, index) => <li key={suggestion}><span aria-hidden="true"><Icon name={(["globe", "camera", "laptop", "sprout"] as const)[index]} /></span><p>{suggestion}</p><span className="home-navi-dot" aria-hidden="true"><Icon name="spark-blue" /></span></li>)}</ul><p className="home-navi-example">※ おすすめ内容の表示例です。</p></div>
      </div>
    </section>
  );
}
