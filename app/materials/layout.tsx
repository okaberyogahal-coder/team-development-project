import {Logo} from '../components/Logo';
import {MaterialsNav} from './MaterialsNav';
import './materials.css';

export const metadata = {title: '教材 | ミライフ', description: 'ミライフの教材を見る、自分の教材を投稿する。'};

export default function MaterialsLayout({children}: {children: React.ReactNode}) {
  return <div className="materials-shell">
    <header className="materials-header">
      <Logo priority />
      <span className="materials-header-caption">学ぶ・教えるを、みんなのチカラに。</span>
      <MaterialsNav />
    </header>
    <main className="materials-main">{children}</main>
    <footer className="materials-footer"><span>ME LIFE</span> 小さな一歩が、未来を変える。</footer>
  </div>;
}
