// Prize pool card: monobank jar progress and how the money is split.
import { Beer, Crown, Heart, Medal, Star } from 'lucide-react';
import type { PrizePool } from '@/server/prizepool';
import { fmtNum } from '@/lib/format';
import { cx, Panel } from './ui/basic';

const T = {
  uk: { title: 'Призовий фонд', of: 'з', fee: 'Вхід — {fee} ₴ з гравця, усе йде в банку', donate: 'Задонатити {fee} ₴', paid: 'Внесли: {n} з {max} гравців', live: 'Сума з банки monobank', first: '1 місце', second: '2 місце', third: '3 місце', mvp: 'MVP турніру', beer: '+ ящик пива «Різдвяне»', atGoal: 'при повній банці {v} ₴' },
  en: { title: 'Prize pool', of: 'of', fee: 'Entry — {fee} UAH per player, all of it goes to the jar', donate: 'Donate {fee} UAH', paid: 'Paid: {n} of {max} players', live: 'Live total from the monobank jar', first: '1st place', second: '2nd place', third: '3rd place', mvp: 'Tournament MVP', beer: '+ a crate of Christmas beer', atGoal: 'with a full jar {v} UAH' },
};
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));

export function PrizePoolCard({ pool, lang, className }: { pool: PrizePool; lang: 'uk' | 'en'; className?: string }) {
  if (!pool.enabled) return null;
  const t = T[lang];
  const pct = pool.goal ? Math.min(100, (pool.collected / pool.goal) * 100) : 0;
  const icons = { first: Crown, second: Medal, third: Star, mvp: Heart } as const;
  return (
    <Panel frost hud className={cx('p-5 sm:p-7', className)}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="display text-xl font-semibold text-snow sm:text-2xl">{t.title}</h2>
          <p className="mt-1 text-sm text-mute">{fill(t.fee, { fee: pool.entryFee })}</p>
        </div>
        <p className="nums text-right"><span className="text-3xl font-semibold text-gold sm:text-4xl">{fmtNum(pool.collected, lang)} ₴</span><span className="ml-2 text-mute">{t.of} {fmtNum(pool.goal, lang)} ₴</span></p>
      </div>
      <div className="mt-4 h-4 overflow-hidden rounded-full bg-night/70 ring-1 ring-frost/10" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-[linear-gradient(90deg,#a274ff,#f2c46d)] shadow-[0_0_18px_rgb(242_196_109/0.5)] transition-[width] duration-700" style={{ width: `${Math.max(pct, pool.collected ? 2 : 0)}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-mute">
        <span>{pool.source === 'monobank' ? t.live : fill(t.paid, { n: pool.paidPlayers, max: pool.maxPlayers })}</span>
        <span className="nums">{Math.round(pct)}%</span>
      </div>
      <ul className="mt-5 grid gap-3 sm:grid-cols-4">
        {pool.shares.map((s) => { const I = icons[s.key]; return (
          <li key={s.key} className={cx('tile p-3.5', s.key === 'first' && 'border-gold/40 bg-gold/[0.07]')}>
            <div className="flex items-center gap-2 text-sm text-mute"><I className={cx('size-4', s.key === 'first' ? 'text-gold' : 'text-violet')} />{t[s.key]} · <span className="nums">{s.pct}%</span></div>
            <p className="nums mt-1.5 text-xl font-semibold text-snow">{fmtNum(s.amount, lang)} ₴</p>
            {s.key === 'first' && <p className="mt-1 flex items-center gap-1.5 text-xs text-gold"><Beer className="size-3.5" />{t.beer}</p>}
            {pool.collected < pool.goal && <p className="nums mt-1 text-[11px] text-faint">{fill(t.atGoal, { v: fmtNum(s.atGoal, lang) })}</p>}
          </li>); })}
      </ul>
      {pool.jarUrl && <a href={pool.jarUrl} target="_blank" rel="noreferrer" className="mt-5 inline-flex h-11 items-center gap-2 rounded-[10px] bg-gold px-5 text-sm font-semibold text-night shadow-[0_0_24px_rgb(242_196_109/0.35)] transition hover:brightness-110">{fill(t.donate, { fee: pool.entryFee })}</a>}
    </Panel>
  );
}
