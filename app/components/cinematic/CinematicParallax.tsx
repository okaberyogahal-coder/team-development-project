'use client';

import { useEffect } from 'react';

export function CinematicParallax() {
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (reduced) return;

    const root = document.querySelector<HTMLElement>('.home-page');
    if (!root) return;

    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let rafId = 0;
    let active = true;

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      targetX = (event.clientX / w - 0.5) * 2;
      targetY = (event.clientY / h - 0.5) * 2;
    };

    const onPointerLeave = () => {
      targetX = 0;
      targetY = 0;
    };

    const updateScroll = () => {
      const maxScroll = Math.max(420, window.innerHeight * 0.85);
      const progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      root.style.setProperty('--scroll-p', progress.toFixed(4));
    };

    const tick = () => {
      if (!active) return;
      curX += (targetX - curX) * 0.09;
      curY += (targetY - curY) * 0.09;
      if (Math.abs(curX) > 0.0005 || Math.abs(curY) > 0.0005 || Math.abs(targetX) > 0 || Math.abs(targetY) > 0) {
        root.style.setProperty('--mx', curX.toFixed(4));
        root.style.setProperty('--my', curY.toFixed(4));
      }
      rafId = window.requestAnimationFrame(tick);
    };

    updateScroll();
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave, { passive: true });
    window.addEventListener('scroll', updateScroll, { passive: true });
    rafId = window.requestAnimationFrame(tick);

    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
      window.removeEventListener('scroll', updateScroll);
    };
  }, []);

  return null;
}
