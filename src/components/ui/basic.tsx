// Server-safe UI primitives (no hooks).
import Link from 'next/link';
import clsx from 'clsx';
import type { ComponentProps, ReactNode } from 'react';
import { ArrowDown, ArrowUp, Minus } from 'lucide-react';

export const cx = clsx;

type Variant = 'primary' | 'ghost' | 'quiet' | 'danger' | 'gold';
const variants: Record<Variant, string> = {
  primary: 'bg-violet text-night hover:bg-[#b38cff] shadow-glow',
  ghost: 'border border-frost/15 bg-white/[0.03] text-snow hover:border-frost/35 hover:bg-white/[0.06]',
  quiet: 'text-mute hover:text-snow hover:bg-white/[0.05]',
  danger: 'border border-loss/40 text-loss hover:bg-loss/10',
  gold: 'bg-gold text-night hover:bg-[#f6d48e]',
};
const sizes = { sm: 'h-8 px-3 text-[13px] gap-1.5', md: 'h-10 px-4 text-sm gap-2', lg: 'h-12 px-6 text-[15px] gap-2' };

export function buttonClass(variant: Variant = 'primary', size: keyof typeof sizes = 'md', extra?: string) {
  return cx('inline-flex select-none items-center justify-center rounded-[10px] font-semibold transition-[background,border,color,transform,box-shadow] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45', variants[variant], sizes[size], extra);
}

export function Button({ variant = 'primary', size = 'md', className, ...p }: ComponentProps<'button'> & { variant?: Variant; size?: keyof typeof sizes }) {
  return <button type="button" className={buttonClass(variant, size, className)} {...p} />;
}

export function LinkButton({ variant = 'primary', size = 'md', className, ...p }: ComponentProps<typeof Link> & { variant?: Variant; size?: keyof typeof sizes }) {
  return <Link className={buttonClass(variant, size, className)} {...p} />;
}

export function Panel({ className, frost, hud, as = 'section', ...p }: Omit<ComponentProps<'section'>, 'ref'> & { frost?: boolean; hud?: boolean; as?: 'section' | 'div' | 'article' }) {
  const As = as as 'section';
  return <As className={cx('panel', frost && 'panel-frost', hud && 'hud-corners', className)} {...p} />;
}

export function SectionTitle({ title, action, sub, id }: { title: ReactNode; action?: ReactNode; sub?: ReactNode; id?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1" id={id}>
      <div>
        <h2 className="text-lg font-semibold sm:text-xl">{title}</h2>
        {sub && <p className="mt-1 max-w-[65ch] text-sm text-mute">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, lead, children }: { title: ReactNode; lead?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4 pt-2">
      <div>
        <h1 className="text-3xl font-bold sm:text-4xl">{title}</h1>
        {lead && <p className="mt-2 max-w-[68ch] text-mute">{lead}</p>}
      </div>
      {children}
    </header>
  );
}

const tones = {
  neutral: 'bg-white/[0.06] text-mute', violet: 'bg-violet/15 text-violet', frost: 'bg-frost/10 text-frost', gold: 'bg-gold/15 text-gold',
  win: 'bg-win/12 text-win', loss: 'bg-loss/12 text-loss', live: 'bg-live/15 text-live',
};
export type Tone = keyof typeof tones;
export function Badge({ tone = 'neutral', className, children, dot }: { tone?: Tone; className?: string; children: ReactNode; dot?: boolean }) {
  return (
    <span className={cx('inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-medium', tones[tone], className)}>
      {dot && <span className={cx('size-1.5 rounded-full bg-current', tone === 'live' && 'live-dot')} />}
      {children}
    </span>
  );
}

export const statusTone = (s: string): Tone => ({
  LIVE: 'live', UPCOMING: 'frost', COMPLETED: 'neutral', POSTPONED: 'gold', CANCELLED: 'loss',
  PENDING: 'gold', APPROVED: 'win', REJECTED: 'loss', PROCESSING: 'frost', DELIVERED: 'win', DISQUALIFIED: 'loss',
  OPEN: 'frost', WON: 'win', LOST: 'loss', REFUNDED: 'neutral', VERIFIED: 'win', PENDING_MANUAL_REVIEW: 'gold', UNVERIFIED: 'neutral',
  qualified: 'win', eliminated: 'loss', active: 'frost', ACTIVE: 'win', SUSPENDED: 'loss', PENDING_ACTIVATION: 'gold',
} as Record<string, Tone>)[s] ?? 'neutral';

function initials(name: string) {
  return name.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
}

export function Avatar({ src, name, size = 36, className }: { src?: string | null; name: string; size?: number; className?: string }) {
  const style = { width: size, height: size };
  if (src) return <img src={src} alt="" width={size} height={size} style={style} className={cx('shrink-0 rounded-full object-cover ring-1 ring-frost/15', className)} loading="lazy" />;
  return (
    <span style={{ ...style, fontSize: size * 0.38 }} aria-hidden className={cx('nums inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-deep/80 to-ink-2 font-semibold text-frost ring-1 ring-frost/15', className)}>
      {initials(name)}
    </span>
  );
}

export function TeamLogo({ team, size = 36, className }: { team: { name: string; tag?: string; logoUrl?: string | null } | null; size?: number; className?: string }) {
  const style = { width: size, height: size };
  if (team?.logoUrl) return <img src={team.logoUrl} alt="" width={size} height={size} style={style} className={cx('shrink-0 rounded-[8px] object-contain', className)} loading="lazy" />;
  return (
    <span style={{ ...style, fontSize: size * 0.32 }} aria-hidden className={cx('nums inline-flex shrink-0 items-center justify-center rounded-[8px] border border-frost/15 bg-ink-2 font-bold text-frost', className)}>
      {team ? (team.tag || initials(team.name)).slice(0, 4) : '?'}
    </span>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      {icon && <div className="text-frost-dim">{icon}</div>}
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-[48ch] text-sm text-mute">{children}</p>}
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton', className)} aria-hidden />;
}

export function Progress({ value, tone = 'violet', className, label }: { value: number; tone?: 'violet' | 'gold' | 'frost' | 'win'; className?: string; label?: string }) {
  const color = { violet: 'bg-violet', gold: 'bg-gold', frost: 'bg-frost', win: 'bg-win' }[tone];
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={cx('h-2 overflow-hidden rounded-full bg-white/[0.06]', className)} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cx('h-full rounded-full transition-[width] duration-700', color)} style={{ width: `${v}%` }} />
    </div>
  );
}

export function RankDelta({ current, previous }: { current: number; previous: number | null | undefined }) {
  if (previous == null || previous === current) return <Minus className="size-3.5 text-faint" aria-label="no change" />;
  const up = previous > current;
  return (
    <span className={cx('nums inline-flex items-center gap-0.5 text-xs', up ? 'text-win' : 'text-loss')} aria-label={up ? `up ${previous - current}` : `down ${current - previous}`}>
      {up ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}{Math.abs(previous - current)}
    </span>
  );
}

export function Stat({ label, value, sub, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cx('min-w-0', className)}>
      <div className={cx('nums truncate text-2xl font-semibold', !(typeof value === 'string' && /[%/]/.test(value)) && 'display')}>{value}</div>
      <div className="mt-0.5 text-xs text-mute">{label}</div>
      {sub && <div className="mt-1 text-xs text-faint">{sub}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-ink px-1.5 py-0.5 text-[11px] text-mute">{children}</kbd>;
}

export function Tip({ text, children }: { text: string; children: ReactNode }) {
  return (
    <span className="group relative inline-flex" tabIndex={0}>
      {children}
      <span role="tooltip" className="pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-50 w-max max-w-[260px] -translate-x-1/2 rounded-lg border border-frost/15 bg-ink-2 px-2.5 py-1.5 text-xs text-snow opacity-0 shadow-deep transition-opacity duration-150 group-hover:opacity-100 group-focus:opacity-100">
        {text}
      </span>
    </span>
  );
}
