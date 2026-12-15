'use client';
// Client UI primitives: modal, tabs, counters, countdown, confetti, form fields.
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useI18n } from '../providers';
import { cx } from './basic';

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    setTimeout(() => ref.current?.querySelector<HTMLElement>('input,button:not([data-close]),select,textarea')?.focus(), 30);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus(); };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[70] flex items-end justify-center bg-night/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div ref={ref} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}
            className={cx('panel panel-frost max-h-[92vh] w-full overflow-y-auto scrollbar-thin rounded-b-none sm:rounded-b-[18px]', wide ? 'sm:max-w-3xl' : 'sm:max-w-md')}
            initial={{ y: 24, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 16, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 32 }}>
            <div className="flex items-start justify-between gap-4 border-b border-frost/[0.07] px-5 py-4">
              <h2 className="text-base font-semibold">{title}</h2>
              <button data-close onClick={onClose} className="-m-1 rounded-md p-1 text-mute hover:text-snow" aria-label="Close"><X className="size-5" /></button>
            </div>
            <div className="px-5 py-4">{children}</div>
            {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-frost/[0.07] px-5 py-3">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange, className, size = 'md' }: { tabs: { key: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; className?: string; size?: 'sm' | 'md' }) {
  const id = useId();
  return (
    <div role="tablist" className={cx('flex max-w-full gap-1 overflow-x-auto scrollbar-thin rounded-[12px] border border-frost/[0.08] bg-night/40 p-1', className)}>
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)}
          className={cx('relative shrink-0 rounded-[9px] font-medium transition-colors', size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-9 px-3.5 text-sm', value === t.key ? 'text-snow' : 'text-mute hover:text-snow')}>
          {value === t.key && <motion.span layoutId={`tab-${id}`} className="absolute inset-0 rounded-[9px] bg-violet/20 ring-1 ring-violet/40" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          <span className="relative">{t.label}</span>
        </button>
      ))}
    </div>
  );
}

export function AnimatedNumber({ value, decimals = 0, className }: { value: number; decimals?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const { lang } = useI18n();
  const [shown, setShown] = useState(reduce ? value : 0);
  useEffect(() => {
    if (!inView) return;
    if (reduce) { setShown(value); return; }
    let raf = 0; const start = performance.now(); const from = 0; const dur = 1100;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur); const e = 1 - Math.pow(1 - p, 3);
      setShown(from + (value - from) * e);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, value, reduce]);
  return <span ref={ref} className={className}>{new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(shown)}</span>;
}

export function Countdown({ to, className }: { to: string | Date; className?: string }) {
  const { t } = useI18n();
  const target = new Date(to).getTime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  const left = Math.max(0, target - (now ?? target));
  const parts = [
    { v: Math.floor(left / 864e5), l: t.common.days }, { v: Math.floor((left % 864e5) / 36e5), l: t.common.hours },
    { v: Math.floor((left % 36e5) / 6e4), l: t.common.minutes }, { v: Math.floor((left % 6e4) / 1e3), l: t.common.seconds },
  ];
  return (
    <div className={cx('flex items-end gap-2 sm:gap-3', className)} role="timer" aria-live="off">
      {parts.map((p, i) => (
        <div key={i} className="flex items-end gap-2 sm:gap-3">
          {i > 0 && <span className="nums display pb-3 text-2xl text-frost-dim sm:text-4xl" aria-hidden>:</span>}
          <div className="text-center">
            <div className="nums display w-[2.2ch] text-[44px] font-semibold leading-none text-frost tabular-nums sm:text-[72px]" suppressHydrationWarning>{now == null ? '--' : String(p.v).padStart(2, '0')}</div>
            <div className="mt-2 text-xs text-mute">{p.l}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

// Celebration burst on a canvas; respects reduced motion.
export function burstConfetti(origin?: { x: number; y: number }) {
  if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas');
  Object.assign(c.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '90' });
  c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio;
  document.body.appendChild(c);
  const ctx = c.getContext('2d')!; ctx.scale(devicePixelRatio, devicePixelRatio);
  const ox = origin?.x ?? innerWidth / 2, oy = origin?.y ?? innerHeight / 3;
  const colors = ['#a274ff', '#cfe6ff', '#f2c46d', '#5ee6a8', '#ffffff'];
  const ps = Array.from({ length: 140 }, () => ({ x: ox, y: oy, vx: (Math.random() - 0.5) * 12, vy: Math.random() * -11 - 3, r: Math.random() * 6 + 3, a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 0.3, c: colors[(Math.random() * colors.length) | 0], snow: Math.random() < 0.25 }));
  let frame = 0;
  const step = () => {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of ps) {
      p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.globalAlpha = Math.max(0, 1 - frame / 140); ctx.fillStyle = p.c;
      if (p.snow) { ctx.beginPath(); ctx.arc(0, 0, p.r / 2, 0, Math.PI * 2); ctx.fill(); } else ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
      ctx.restore();
    }
    if (++frame < 150) requestAnimationFrame(step); else c.remove();
  };
  requestAnimationFrame(step);
}

const fieldBase = 'w-full rounded-[10px] border border-frost/12 bg-night/60 px-3 text-sm text-snow placeholder:text-faint transition-colors hover:border-frost/25 focus:border-violet focus:outline-none focus:ring-2 focus:ring-violet/30 disabled:opacity-50 aria-[invalid=true]:border-loss';

export function Field({ label, hint, error, children, className }: { label: ReactNode; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1.5 block text-[13px] font-medium text-snow/90">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-loss">{error}</span> : hint ? <span className="mt-1 block text-xs text-faint">{hint}</span> : null}
    </label>
  );
}
export function Input({ className, ...p }: ComponentProps<'input'>) { return <input className={cx(fieldBase, 'h-10', className)} {...p} />; }
export function Textarea({ className, ...p }: ComponentProps<'textarea'>) { return <textarea className={cx(fieldBase, 'min-h-[90px] py-2', className)} {...p} />; }
export function Select({ className, ...p }: ComponentProps<'select'>) { return <select className={cx(fieldBase, 'h-10 appearance-none pr-8', className)} {...p} />; }
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className="flex items-center gap-3 text-left text-sm disabled:opacity-50">
      <span className={cx('relative h-6 w-10 shrink-0 rounded-full transition-colors', checked ? 'bg-violet' : 'bg-white/10')}>
        <span className={cx('absolute top-1 size-4 rounded-full bg-snow transition-transform', checked ? 'translate-x-5' : 'translate-x-1')} />
      </span>
      <span>{label}</span>
    </button>
  );
}
