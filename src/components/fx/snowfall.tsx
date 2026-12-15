'use client';
import { useEffect, useRef } from 'react';

const COUNTS = { off: 0, low: 45, medium: 95, high: 170 } as const;

// Lightweight canvas snowfall. Pauses in background tabs, thins out on small screens, off for reduced motion.
export function Snowfall({ intensity }: { intensity: keyof typeof COUNTS }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || intensity === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d')!;
    let w = 0, h = 0, raf = 0, running = true;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => { w = innerWidth; h = innerHeight; canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    resize();
    const n = Math.round(COUNTS[intensity] * (w < 700 ? 0.5 : 1));
    const flakes = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, r: Math.random() * 2.2 + 0.6, s: Math.random() * 0.6 + 0.25, d: Math.random() * Math.PI * 2, o: Math.random() * 0.5 + 0.25 }));
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(50, now - last) / 16.7; last = now;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.d += 0.01 * dt; f.y += f.s * f.r * 0.45 * dt; f.x += Math.sin(f.d) * 0.35 * dt;
        if (f.y > h + 5) { f.y = -5; f.x = Math.random() * w; }
        if (f.x > w + 5) f.x = -5; else if (f.x < -5) f.x = w + 5;
        ctx.globalAlpha = f.o; ctx.fillStyle = '#e8f2ff';
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      }
      if (running) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    const vis = () => { running = !document.hidden; if (running) { last = performance.now(); raf = requestAnimationFrame(draw); } else cancelAnimationFrame(raf); };
    addEventListener('resize', resize); document.addEventListener('visibilitychange', vis);
    return () => { running = false; cancelAnimationFrame(raf); removeEventListener('resize', resize); document.removeEventListener('visibilitychange', vis); };
  }, [intensity]);
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-0 h-full w-full" />;
}
