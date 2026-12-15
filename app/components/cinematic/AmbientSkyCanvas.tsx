'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useSky } from './SkyProvider';
import type { SkyMode } from '../../../shared/sky-theme';

type Particle = {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  phase: number;
  speed: number;
  hue: string;
};

type ShootingStar = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  length: number;
};

function createParticles(mode: SkyMode, w: number, h: number): Particle[] {
  const count = mode === 'night' ? 48 : mode === 'sunset' ? 24 : mode === 'morning' ? 22 : 16;
  const palettes: Record<SkyMode, string[]> = {
    morning: ['255, 224, 184', '255, 210, 220', '255, 250, 236'],
    day: ['255, 255, 255', '255, 244, 198', '194, 234, 255'],
    sunset: ['255, 216, 152', '255, 182, 156', '255, 240, 204'],
    night: ['240, 246, 255', '200, 222, 252', '252, 240, 206'],
  };
  const colors = palettes[mode];
  return Array.from({ length: count }, (_, i) => {
    const isStar = mode === 'night';
    return {
      x: Math.random() * w,
      y: isStar ? Math.random() * h * 0.56 : Math.random() * h * 0.72,
      r: isStar ? 0.55 + Math.random() * 0.95 : 1.8 + Math.random() * 4.2,
      vx: isStar ? 0 : (mode === 'sunset' ? -0.1 - Math.random() * 0.14 : 0.08 + Math.random() * 0.12),
      vy: isStar ? 0 : (mode === 'morning' ? -0.12 - Math.random() * 0.16 : -0.07 - Math.random() * 0.1),
      alpha: isStar ? 0.22 + Math.random() * 0.42 : 0.1 + Math.random() * 0.18,
      phase: Math.random() * Math.PI * 2,
      speed: isStar ? 0.008 + Math.random() * 0.014 : 0.007 + Math.random() * 0.01,
      hue: colors[i % colors.length],
    };
  });
}

export function AmbientSkyCanvas() {
  const { sky } = useSky();
  const pathname = usePathname();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Pause background particle canvas on /plaza so full GPU stays dedicated to Unity WebGL.
  const disabled = pathname?.startsWith('/plaza');

  useEffect(() => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let particles = createParticles(sky, width, height);
    let shootingStar: ShootingStar | null = null;
    let nextStarAt = performance.now() + 7500 + Math.random() * 6000;
    let rafId = 0;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles = createParticles(sky, width, height);
    };
    resize();
    window.addEventListener('resize', resize, { passive: true });

    const drawFrame = (now: number) => {
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.phase += p.speed;
        if (!reducedMotion) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x > width + 20) p.x = -20;
          else if (p.x < -20) p.x = width + 20;
          if (p.y < -20) p.y = height + 20;
          else if (p.y > height + 20) p.y = -20;
        }
        const twinkle = 0.55 + 0.45 * Math.sin(p.phase);
        const a = p.alpha * twinkle;

        if (sky === 'night') {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${p.hue}, ${a.toFixed(3)})`;
          ctx.fill();
        } else {
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 2.2);
          grad.addColorStop(0, `rgba(${p.hue}, ${a.toFixed(3)})`);
          grad.addColorStop(1, `rgba(${p.hue}, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Subtle occasional shooting star high in the night sky
      if (sky === 'night' && !reducedMotion) {
        if (!shootingStar && now >= nextStarAt) {
          shootingStar = {
            x: width * (0.4 + Math.random() * 0.48),
            y: height * (0.04 + Math.random() * 0.16),
            vx: -9.5 - Math.random() * 4,
            vy: 3.4 + Math.random() * 2,
            life: 0,
            maxLife: 34 + Math.random() * 14,
            length: 76 + Math.random() * 44,
          };
          nextStarAt = now + 10000 + Math.random() * 8000;
        }
        if (shootingStar) {
          const s = shootingStar;
          s.x += s.vx;
          s.y += s.vy;
          s.life++;
          const progress = s.life / s.maxLife;
          const opacity = progress < 0.25 ? progress / 0.25 : Math.max(0, 1 - (progress - 0.25) / 0.75);
          const mag = Math.hypot(s.vx, s.vy) || 1;
          const tailX = s.x - (s.vx / mag) * s.length;
          const tailY = s.y - (s.vy / mag) * s.length;
          const grad = ctx.createLinearGradient(s.x, s.y, tailX, tailY);
          grad.addColorStop(0, `rgba(248, 250, 255, ${(opacity * 0.68).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(180, 215, 255, 0)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.25;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(tailX, tailY);
          ctx.stroke();
          if (s.life >= s.maxLife) shootingStar = null;
        }
      }

      if (!reducedMotion && !document.hidden) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        window.cancelAnimationFrame(rafId);
      } else if (!reducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sky, disabled]);

  if (disabled) return null;
  return <canvas ref={canvasRef} className="melife-ambient-sky-canvas" aria-hidden="true" />;
}
