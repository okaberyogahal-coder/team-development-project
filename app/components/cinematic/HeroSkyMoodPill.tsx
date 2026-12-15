'use client';

import { SKY_META } from '../../../shared/sky-theme';
import { useSky } from './SkyProvider';

export function HeroSkyMoodPill() {
  const { sky } = useSky();
  const meta = SKY_META[sky];

  return (
    <span className={`home-sky-pill is-${sky}`} aria-live="polite">
      <span className="home-sky-pill-dot" aria-hidden="true" />
      <span>{meta.title}</span>
    </span>
  );
}
