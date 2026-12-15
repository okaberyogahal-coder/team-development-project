'use client';

import { useEffect, useState } from 'react';

const INTRO_SESSION_KEY = 'melife_intro_seen_v1';

export function OpeningCurtain() {
  const [phase, setPhase] = useState<'idle' | 'playing' | 'fading' | 'done'>('idle');

  useEffect(() => {
    try {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      const hasHash = Boolean(window.location.hash);
      const seen = window.sessionStorage.getItem(INTRO_SESSION_KEY) === '1';
      if (reduced || hasHash || seen) {
        return;
      }
      window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      return;
    }

    const startTimer = window.setTimeout(() => setPhase('playing'), 10);
    const fadeTimer = window.setTimeout(() => setPhase('fading'), 120);
    const doneTimer = window.setTimeout(() => setPhase('done'), 640);

    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  if (phase === 'idle' || phase === 'done') return null;

  return (
    <div
      className={`melife-opening-curtain${phase === 'fading' ? ' is-fading' : ''}`}
      aria-hidden="true"
    >
      <div className="melife-opening-orb" />
    </div>
  );
}
