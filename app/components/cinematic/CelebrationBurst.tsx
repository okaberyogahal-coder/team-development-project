'use client';

import { useEffect, useRef } from 'react';
import { melifeSound } from './MelifeSound';

type ConfettiPiece = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vRot: number;
  color: string;
  shape: 'ribbon' | 'star' | 'dot';
  life: number;
  maxLife: number;
};

const PALETTE = ['#f2c94c', '#3b82f6', '#e879a0', '#2eb67d', '#f2994a', '#f8fafc'];

export function CelebrationBurst({
  trigger,
  sound = true,
}: {
  trigger: number | boolean;
  sound?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastTriggerRef = useRef<number | boolean>(false);

  useEffect(() => {
    if (!trigger || trigger === lastTriggerRef.current) return;
    lastTriggerRef.current = trigger;

    if (sound) melifeSound.playCelebrate();

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const originX = width * 0.5;
    const originY = Math.min(height * 0.34, 280);
    const shapes: ConfettiPiece['shape'][] = ['ribbon', 'ribbon', 'dot', 'star'];
    const pieces: ConfettiPiece[] = Array.from({ length: 42 }, (_, i) => {
      const angle = -Math.PI + Math.random() * Math.PI * 1.4 - Math.PI * 0.2;
      const speed = 3.8 + Math.random() * 6.8;
      return {
        x: originX + (Math.random() - 0.5) * 84,
        y: originY + (Math.random() - 0.5) * 24,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.2,
        size: 3.6 + Math.random() * 4.2,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.2,
        color: PALETTE[i % PALETTE.length],
        shape: shapes[i % shapes.length],
        life: 0,
        maxLife: 64 + Math.random() * 28,
      };
    });

    let rafId = 0;
    const drawStar = (x: number, y: number, r: number, rot: number, color: string, alpha: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.lineTo(Math.cos(a + Math.PI / 4) * (r * 0.34), Math.sin(a + Math.PI / 4) * (r * 0.34));
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const tick = () => {
      ctx.clearRect(0, 0, width, height);
      let alive = 0;

      for (const p of pieces) {
        if (p.life >= p.maxLife) continue;
        alive++;
        p.life++;
        p.vx *= 0.982;
        p.vy = p.vy * 0.985 + 0.19;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vRot;
        const progress = p.life / p.maxLife;
        const alpha = progress < 0.72 ? 1 : Math.max(0, 1 - (progress - 0.72) / 0.28);

        if (p.shape === 'star') {
          drawStar(p.x, p.y, p.size * 1.15, p.rot, p.color, alpha);
        } else if (p.shape === 'dot') {
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.45, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size * 0.65, -p.size * 0.28, p.size * 1.3, p.size * 0.56);
          ctx.restore();
        }
      }

      if (alive > 0) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, width, height);
    };
  }, [trigger, sound]);

  return <canvas ref={canvasRef} className="melife-celebration-canvas" aria-hidden="true" />;
}
