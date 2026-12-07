import Link from 'next/link';
import {Logo} from '../components/Logo';
import './materials.css';

export const metadata = {title: '教材 | ミライフ', description: 'ミライフの教材を見る、自分の教材を投稿する。'};

export default function MaterialsLayout({children}: {children: React.ReactNode}) {
  return <div className="materials-shell">
    <header className="materials-header">
      <Logo priority />
      <nav aria-label="教材メニュー">
        <Link href="/materials">教材を探す</Link>
        <Link href="/materials/manage">自分の教材</Link>
        <Link href="/plaza">広場へ</Link>
      </nav>
    </header>
    <main className="materials-main">{children}</main>
  </div>;
}
