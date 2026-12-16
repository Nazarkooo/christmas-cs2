'use client';
// HEART OF HOPE — the spectators' charity jar as a holographic heart that fills with emerald energy.
// Data comes from the prize-pool payload (live monobank charity jar, or donations recorded by organisers).
import { HeartHandshake } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { PrizePool } from '@/server/prizepool';
import { fmtNum } from '@/lib/format';
import { useTween } from '@/lib/use-tween';
import { cx } from './ui/basic';
import { burstConfetti } from './ui/interactive';

const T = {
  uk: { label: 'Шкала добра', lead: 'Усі донати глядачів — на «{name}». Кожна гривня — і на добру справу, і {rate} AppexCoins тобі.', of: 'з', donate: 'Задонатити від {min} ₴', live: 'наживо з банки глядачів', manual: 'оновлюється автоматично', donors: 'донорів: {n}', done: 'Ціль досягнута — дякуємо!', heart: 'Серце наповнене на {p}%: {v} ₴ з {g} ₴',
    ms: ['Перше тепло', 'Серце б’ється', 'Разом сильніші', 'Ціль досягнута!'] },
  en: { label: 'Heart of hope', lead: 'All spectators’ donations go to “{name}”. Every hryvnia does good and gives you {rate} AppexCoins.', of: 'of', donate: 'Donate from {min} UAH', live: 'live from the spectators’ jar', manual: 'updates automatically', donors: 'donors: {n}', done: 'Goal reached — thank you!', heart: 'Heart filled {p}%: {v} of {g} UAH',
    ms: ['First warmth', 'Heart is beating', 'Stronger together', 'Goal reached!'] },
};
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));

// Heart geometry (viewBox 200×184): the liquid level runs from TOP to BOTTOM.
const HEART = 'M100 176 C42 134 8 102 8 62 C8 32 31 10 58 10 C77 10 92 21 100 37 C108 21 123 10 142 10 C169 10 192 32 192 62 C192 102 158 134 100 176 Z';
const TOP = 10, BOTTOM = 176, H = BOTTOM - TOP;
const MILESTONES = [25, 50, 75, 100];

export function HeartOfHope({ c, rate, fanMin, lang }: { c: PrizePool['charity']; rate: number; fanMin: number; lang: 'uk' | 'en' }) {
  const t = T[lang];
  const uid = useId().replace(/:/g, '');
  const raw = c.goal ? c.collected / c.goal : 0;
  const target = Math.max(0, Math.min(1, raw));
  // Start empty and rise to the real level after mount, so the first view animates; later changes animate from the previous level.
  const [level, setLevel] = useState(0);
  useEffect(() => { const id = requestAnimationFrame(() => setLevel(target)); return () => cancelAnimationFrame(id); }, [target]);
  const money = useTween(c.collected, 1600);
  const pct = useTween(target * 100, 1600);
  const prev = useRef(c.collected);
  const box = useRef<HTMLDivElement>(null);
  const [beat, setBeat] = useState(0);
  useEffect(() => {
    if (c.collected > prev.current) {
      setBeat((b) => b + 1); // one stronger beat on every new donation
      if (prev.current < c.goal && c.collected >= c.goal && box.current) {
        const r = box.current.getBoundingClientRect(); burstConfetti({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      }
    }
    prev.current = c.collected;
  }, [c.collected, c.goal]);
  const complete = raw >= 1;
  const y = BOTTOM - H * level - (level >= 0.999 ? 12 : 0); // liquid surface (a little higher when full, so the lobes are covered)
  const glow = 0.18 + 0.62 * level;

  return (
    <div className={cx('hoh relative', complete && 'hoh-complete')} style={{ ['--glow' as string]: glow }}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5ee6a8]">
            <svg viewBox="0 0 24 24" className="size-4" aria-hidden><path d="M12 21C6 16.5 2.5 13.2 2.5 9.1 2.5 6 4.9 3.6 7.9 3.6c1.8 0 3.3 1 4.1 2.4.8-1.4 2.3-2.4 4.1-2.4 3 0 5.4 2.4 5.4 5.5 0 4.1-3.5 7.4-9.5 11.9z" fill="currentColor" /></svg>
            {t.label}
          </p>
          <p className="mt-1.5 max-w-[60ch] text-sm text-mute">{fill(t.lead, { name: c.name, rate })}</p>
        </div>
      </div>

      <div className="mt-5 grid items-center gap-6 sm:grid-cols-[minmax(0,260px)_1fr] lg:grid-cols-[minmax(0,300px)_1fr]">
        {/* the heart */}
        <div ref={box} className="relative mx-auto w-full max-w-[300px]">
          <div className="hoh-aura" aria-hidden />
          <svg viewBox="0 0 220 196" className={cx('hoh-svg relative block w-full', beat > 0 && 'hoh-kick')} key={beat} role="img" aria-label={fill(t.heart, { p: Math.round(target * 100), v: fmtNum(c.collected, lang), g: fmtNum(c.goal, lang) })}>
            <defs>
              <clipPath id={`hc${uid}`}><path d={HEART} transform="translate(10 6)" /></clipPath>
              <linearGradient id={`hl${uid}`} x1="0" y1="1" x2="0" y2="0">
                <stop offset="0" stopColor="#0b5a3b" /><stop offset=".55" stopColor="#22b673" /><stop offset="1" stopColor="#8ef2c4" />
              </linearGradient>
              <linearGradient id={`hs${uid}`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="rgba(201,229,255,.55)" /><stop offset=".5" stopColor="rgba(94,230,168,.35)" /><stop offset="1" stopColor="rgba(121,60,255,.35)" />
              </linearGradient>
              <radialGradient id={`hg${uid}`} cx=".35" cy=".25" r=".8"><stop offset="0" stopColor="rgba(255,255,255,.16)" /><stop offset=".45" stopColor="rgba(255,255,255,.03)" /><stop offset="1" stopColor="rgba(0,0,0,.2)" /></radialGradient>
            </defs>
            <g className="hoh-beat">
              {/* glass body */}
              <path d={HEART} transform="translate(10 6)" fill="rgba(13,9,26,.72)" />
              {/* energy */}
              <g clipPath={`url(#hc${uid})`}>
                <g className="hoh-level" style={{ transform: `translateY(${y + 6}px)` }}>
                  <g className="hoh-wave"><path d="M-220 0 Q-192 -7 -165 0 T-110 0 T-55 0 T0 0 T55 0 T110 0 T165 0 T220 0 T275 0 T330 0 T385 0 T440 0 V220 H-220 Z" fill={`url(#hl${uid})`} /></g>
                  <g className="hoh-wave2" opacity=".45"><path d="M-220 3 Q-195 -3 -170 3 T-120 3 T-70 3 T-20 3 T30 3 T80 3 T130 3 T180 3 T230 3 T280 3 T330 3 T380 3 T430 3 V220 H-220 Z" fill="#b8f7da" /></g>
                  <rect x="0" y="8" width="220" height="220" fill={`url(#hl${uid})`} />
                  {level > 0.02 && [22, 48, 74, 100, 126, 152, 178, 64, 138].map((x, i) => (
                    <circle key={i} className="hoh-p" cx={x + 10} cy={40 + (i % 3) * 30} r={1 + (i % 3) * 0.6} fill="#e9fff5" style={{ animationDelay: `${(i * 0.53) % 3.2}s`, animationDuration: `${3 + (i % 4) * 0.7}s` }} />
                  ))}
                </g>
              </g>
              {/* glass highlight + outline */}
              <path d={HEART} transform="translate(10 6)" fill={`url(#hg${uid})`} />
              <path d={HEART} transform="translate(10 6)" fill="none" stroke={`url(#hs${uid})`} strokeWidth="1.6" />
              <path d="M44 44 C40 56 40 70 46 82" transform="translate(10 6)" stroke="rgba(255,255,255,.18)" strokeWidth="2.5" strokeLinecap="round" fill="none" />
            </g>
            {/* milestone ticks on the right edge of the heart */}
            {MILESTONES.map((m) => {
              const ty = BOTTOM + 6 - H * (m / 100);
              const on = target * 100 >= m;
              return (
                <g key={m} className={cx('hoh-tick', on && 'hoh-tick-on')}>
                  <line x1="196" x2="212" y1={ty} y2={ty} />
                  <circle cx="214" cy={ty} r="2.4" />
                </g>
              );
            })}
          </svg>
          {/* percentage in the heart */}
          <p className="pointer-events-none absolute inset-x-0 top-[38%] text-center">
            <span className="nums display text-4xl font-bold text-white [text-shadow:0_2px_14px_rgba(0,0,0,.7)] sm:text-5xl">{Math.round(pct)}<span className="text-[0.5em] text-[#9af0c8]">%</span></span>
          </p>
        </div>

        {/* numbers, milestones, action */}
        <div className="min-w-0">
          <p className="nums leading-none"><span className="display text-4xl font-bold text-snow sm:text-5xl">{fmtNum(Math.round(money), lang)}</span><span className="ml-1.5 text-2xl text-[#5ee6a8]">₴</span></p>
          <p className="nums mt-1.5 text-sm text-mute">{t.of} {fmtNum(c.goal, lang)} ₴{complete && <span className="ml-2 font-semibold text-[#5ee6a8]">· {t.done}</span>}</p>

          <ol className="mt-5 grid max-w-[520px] grid-cols-1 gap-x-6 gap-y-2.5 min-[420px]:grid-cols-2">
            {MILESTONES.map((m, i) => {
              const on = target * 100 >= m;
              return (
                <li key={m} className={cx('hoh-ms flex items-center gap-2.5 text-sm', on ? 'text-snow' : 'text-faint')}>
                  <span className={cx('nums grid h-6 w-11 flex-none place-items-center rounded-full text-[11px] font-semibold ring-1', on ? 'bg-[#5ee6a8]/20 text-[#9af0c8] ring-[#5ee6a8]/60 hoh-ms-on' : 'ring-frost/15')}>{m}%</span>
                  <span className="truncate">{t.ms[i]}</span>
                </li>
              );
            })}
          </ol>

          <p className="mt-5 flex flex-wrap items-center gap-2 text-xs text-mute">
            <span className={cx('size-1.5 rounded-full', c.source === 'monobank' ? 'bg-[#5ee6a8] shadow-[0_0_8px_#5ee6a8]' : 'bg-violet')} />
            {c.source === 'monobank' ? t.live : t.manual}{c.donors > 0 && <> · {fill(t.donors, { n: c.donors })}</>}
          </p>
          {c.jarUrl && (
            <a href={c.jarUrl} target="_blank" rel="noreferrer" className="hoh-btn mt-4 inline-flex h-12 items-center gap-2.5 px-6 text-sm font-bold text-[#06231a]">
              <HeartHandshake className="size-[18px]" aria-hidden />{fill(t.donate, { min: fanMin })}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
