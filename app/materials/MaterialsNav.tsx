'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';

export function MaterialsNav() {
  const pathname = usePathname() || '';
  const isManage = pathname.startsWith('/materials/manage');
  const isCatalog = pathname === '/materials' || (pathname.startsWith('/materials/') && !isManage);
  return (
    <nav className="materials-nav" aria-label="教材メニュー">
      <Link href="/materials" aria-current={isCatalog ? 'page' : undefined}>教材を探す</Link>
      <Link href="/materials/manage" aria-current={isManage ? 'page' : undefined}>自分の教材</Link>
      <Link href="/ai-navi">AI未来ナビ</Link>
      <Link href="/account">マイページ</Link>
      <Link className="materials-nav-cta" href="/plaza">広場に入る <span aria-hidden="true">↗</span></Link>
    </nav>
  );
}
