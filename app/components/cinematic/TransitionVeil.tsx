'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { melifeSound } from './MelifeSound';

export function TransitionVeil() {
  const pathname = usePathname();
  const prevPathRef = useRef<string | null>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (prevPathRef.current === null) {
      prevPathRef.current = pathname;
      return;
    }
    if (prevPathRef.current === pathname) return;
    prevPathRef.current = pathname;

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    melifeSound.playTransition();
    if (reduced) return;

    const startId = window.setTimeout(() => setActive(true), 0);
    const endId = window.setTimeout(() => setActive(false), 260);
    return () => {
      window.clearTimeout(startId);
      window.clearTimeout(endId);
    };
  }, [pathname]);

  if (!active) return null;
  return <div className="melife-transition-veil" aria-hidden="true" />;
}
