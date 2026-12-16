'use client';
// "Christmas power cell": the prize pool as an energy battery that charges with every monobank deposit.
// Data: initial server value + polling /api/prize-pool (jar is cached for 90 s server-side, so 60 s polling is enough).
import { Beer, Eye, HeartHandshake, MessageSquareText, Swords, Zap } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { PrizePool } from '@/server/prizepool';
import { fmtNum } from '@/lib/format';
import { burstConfetti } from './ui/interactive';
import { cx } from './ui/basic';

const T = {
  uk: { label: 'Призовий фонд', of: 'ціль', progress: 'Заряд', people: 'Внески', fee: 'Вхід {fee} ₴ з гравця — усе йде в банку', live: 'наживо з банки monobank', donate: 'Зробити внесок {fee} ₴', full: 'Повний заряд', first: '1 місце', second: '2 місце', third: '3 місце', mvp: 'MVP турніру', beer: '+ ящик пива «Різдвяне»', atGoal: 'при повній банці {v} ₴', over: 'зібрано', auto: 'оновлюється автоматично', coinsTitle: 'Внесок = AppexCoins', coinsLead: 'Кожна гривня — це {rate} AppexCoins для прогнозів, експресів і магазину нагород. Більше коїнів — більше шансів забрати нагороду і більше права на помилку: одна невдала ставка не обнулить баланс.', pTitle: 'Гравцям', pLead: 'Внесок від {min} ₴ — у призовий фонд. Задонатиш більше — виросте призовий і твій баланс.', fTitle: 'Глядачам', fLead: 'Не граєш, але хочеш вболівати й ставити? Від {min} ₴ на благодійність — і ти в грі.', charity: 'Глядачі зібрали на «{name}»', donors: 'донорів: {n}', charityTitle: 'Шкала добра', charityLead: 'Усі донати глядачів — на «{name}». Кожна гривня — і на добру справу, і 2 AppexCoins тобі.', charityDonate: 'Задонатити від {min} ₴', charityOf: 'з', charityLive: 'наживо з банки глядачів', fanCta: 'Стати глядачем', noteTitle: 'Важливо:', note: 'у коментарі до донату обов’язково вкажіть своє прізвище та ім’я — так ми зрозуміємо, хто зробив внесок.' },
  en: { label: 'Prize pool', of: 'goal', progress: 'Charge', people: 'Entries', fee: 'Entry {fee} UAH per player — all of it goes to the jar', live: 'live from the monobank jar', donate: 'Pay the {fee} UAH entry', full: 'Fully charged', first: '1st place', second: '2nd place', third: '3rd place', mvp: 'Tournament MVP', beer: '+ a crate of Christmas beer', atGoal: 'with a full jar {v} UAH', over: 'collected', auto: 'updates automatically', coinsTitle: 'Donation = AppexCoins', coinsLead: 'Every hryvnia becomes {rate} AppexCoins for predictions, express bets and the rewards shop. More coins — better odds of winning a reward and more room for mistakes: one bad bet won’t wipe you out.', pTitle: 'Players', pLead: 'Entry from {min} UAH goes to the prize pool. Donate more — a bigger prize pool and a bigger balance.', fTitle: 'Spectators', fLead: 'Not playing but want to cheer and bet? From {min} UAH to charity and you’re in.', charity: 'Spectators raised for “{name}”', donors: 'donors: {n}', charityTitle: 'Charity meter', charityLead: 'All spectators’ donations go to “{name}”. Every hryvnia does good and gives you 2 AppexCoins.', charityDonate: 'Donate from {min} UAH', charityOf: 'of', charityLive: 'live from the spectators’ jar', fanCta: 'Become a spectator', noteTitle: 'Important:', note: 'put your last and first name in the donation comment so we know who paid the entry fee.' },
};
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
const AWARD = { first: { c: '#E6C88F', tone: 'gold' }, second: { c: '#cfd6e6', tone: 'silver' }, third: { c: '#A66AFF', tone: 'violet' }, mvp: { c: '#C9E5FF', tone: 'ice' } } as const;

function useTween(target: number, ms = 1400) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = performance.now(), a = from.current, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || a === target) { from.current = target; setV(target); return; }
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ms), e = 1 - Math.pow(1 - k, 3);
      const cur = a + (target - a) * e; setV(cur); from.current = cur;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/** Canvas plasma inside the glass. `level` is 0..1 (eased inside). */
function Energy({ level, surge }: { level: number; surge: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const state = useRef({ level, shown: level, surge: 0 });
  state.current.level = level;
  useEffect(() => { state.current.surge = 1; }, [surge]);
  useEffect(() => {
    const cv = ref.current!; const ctx = cv.getContext('2d')!;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0, H = 0, raf = 0, running = true, visible = true;
    const parts = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), v: 0.04 + Math.random() * 0.1, r: 0.6 + Math.random() * 1.8, a: 0.3 + Math.random() * 0.6 }));
    const resize = () => { const dpr = Math.min(2, devicePixelRatio || 1); const b = cv.getBoundingClientRect(); W = b.width; H = b.height; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    const ro = new ResizeObserver(() => { resize(); if (reduce) draw(0); }); ro.observe(cv); resize();
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && running && !reduce) loop(performance.now()); }); io.observe(cv);
    let last = performance.now();
    function draw(t: number) {
      const s = state.current;
      s.shown += (s.level - s.shown) * (reduce ? 1 : 0.06);
      s.surge = Math.max(0, s.surge - 0.012);
      const L = Math.max(0, Math.min(1, s.shown)), w = W * L, gold = L >= 0.75;
      ctx.clearRect(0, 0, W, H);
      if (w < 2) { // dormant ember
        const g = ctx.createRadialGradient(4, H / 2, 0, 4, H / 2, H * 0.6); g.addColorStop(0, 'rgba(166,106,255,.35)'); g.addColorStop(1, 'rgba(166,106,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); return;
      }
      // plasma body with a living front edge
      const body = ctx.createLinearGradient(0, 0, w, 0);
      body.addColorStop(0, '#2a1178'); body.addColorStop(0.45, '#793CFF'); body.addColorStop(gold ? 0.8 : 1, '#A66AFF'); if (gold) body.addColorStop(1, '#E6C88F');
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, 0);
      for (let y = 0; y <= H; y += 4) ctx.lineTo(w + (L < 1 ? Math.sin(y / 9 + t / 260) * 3.5 + Math.sin(y / 23 - t / 410) * 2.5 : 0), y);
      ctx.lineTo(0, H); ctx.closePath(); ctx.save(); ctx.clip();
      ctx.fillStyle = body; ctx.fillRect(0, 0, w + 8, H);
      // flowing bands
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        for (let X = 0; X <= w + 8; X += 6) { const y = H * (0.2 + i * 0.2) + Math.sin(X / (38 + i * 11) - t / (700 - i * 90)) * H * 0.12; X ? ctx.lineTo(X, y) : ctx.moveTo(X, y); }
        ctx.strokeStyle = i % 2 ? 'rgba(201,229,255,.10)' : 'rgba(230,200,143,.08)'; ctx.lineWidth = H * 0.16; ctx.stroke();
      }
      // particles drifting toward the front
      for (const p of parts) {
        if (!reduce) { p.x += p.v * 0.004 * (1 + s.surge * 3); if (p.x > 1) { p.x = 0; p.y = Math.random(); } }
        const px = p.x * w, py = p.y * H + Math.sin(t / 500 + p.x * 9) * 3;
        ctx.fillStyle = `rgba(${gold && p.x > 0.6 ? '246,226,184' : '226,214,255'},${p.a})`; ctx.beginPath(); ctx.arc(px, py, p.r, 0, 7); ctx.fill();
      }
      // top specular in the liquid
      const sp = ctx.createLinearGradient(0, 0, 0, H); sp.addColorStop(0, 'rgba(255,255,255,.22)'); sp.addColorStop(0.18, 'rgba(255,255,255,0)'); sp.addColorStop(0.85, 'rgba(0,0,0,0)'); sp.addColorStop(1, 'rgba(0,0,0,.25)');
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = sp; ctx.fillRect(0, 0, w + 8, H);
      ctx.restore();
      // front glow (+ surge pulse when the balance grows)
      if (L < 1) {
        const fg = ctx.createRadialGradient(w, H / 2, 0, w, H / 2, H * (0.9 + s.surge));
        fg.addColorStop(0, gold ? 'rgba(246,226,184,.75)' : 'rgba(201,180,255,.7)'); fg.addColorStop(1, 'rgba(121,60,255,0)');
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = fg; ctx.fillRect(w - H * 2, 0, H * 4, H); ctx.globalCompositeOperation = 'source-over';
      }
    }
    function loop(now: number) {
      if (!running || !visible) return;
      if (now - last > 1000 / 45) { draw(now); last = now; }
      raf = requestAnimationFrame(loop);
    }
    if (reduce) draw(0); else raf = requestAnimationFrame(loop);
    return () => { running = false; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, []);
  return <canvas ref={ref} className="absolute inset-0 size-full" aria-hidden />;
}

export function PowerCell({ initial, lang, className }: { initial: PrizePool; lang: 'uk' | 'en'; className?: string }) {
  const t = T[lang];
  const [pool, setPool] = useState(initial);
  const [surge, setSurge] = useState(0);
  const prev = useRef(initial.collected);
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      if (document.hidden) return;
      try { const r = await fetch('/api/prize-pool', { cache: 'no-store' }); if (r.ok && !stop) setPool(await r.json()); } catch { /* keep last */ }
    };
    const id = setInterval(tick, 60_000);
    const vis = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', vis);
    return () => { stop = true; clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, []);

  const raw = pool.goal ? pool.collected / pool.goal : 0;
  const level = Math.min(1, raw);
  const full = raw >= 1;
  useEffect(() => {
    if (pool.collected > prev.current) {
      setSurge((s) => s + 1);
      if (pool.collected >= pool.goal && prev.current < pool.goal && root.current) { const b = root.current.getBoundingClientRect(); burstConfetti({ x: b.left + b.width / 2, y: b.top + b.height / 3 }); }
    }
    prev.current = pool.collected;
  }, [pool.collected, pool.goal]);

  const money = useTween(pool.collected);
  const pct = useTween(Math.min(100, raw * 100));
  const entries = pool.source === 'manual' ? pool.paidPlayers : Math.floor(pool.collected / Math.max(1, pool.entryFee));
  const ticks = [25, 50, 75];

  return (
    <section ref={root} className={cx('pc relative overflow-hidden px-4 py-7 sm:px-8 sm:py-9', full && 'pc-full', className)} aria-label={t.label}>
      <div className="pc-bg" aria-hidden />
      {/* headline numbers */}
      <div className="relative flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div className="min-w-0">
          <p className="pc-kicker">{t.label}</p>
          <p className="nums display mt-2 text-[44px] font-bold leading-[0.9] text-snow sm:text-[72px]" key={surge} data-surge={surge > 0 || undefined}>
            <span className="pc-money">{fmtNum(Math.round(money), lang)}</span><span className="ml-2 text-[0.55em] text-gold">₴</span>
          </p>
          <p className="mt-2 text-sm text-mute">{fill(t.fee, { fee: pool.entryFee })}</p>
        </div>
        <dl className="grid grid-cols-3 gap-x-7 gap-y-1 sm:gap-x-10">
          {[[t.of, `${fmtNum(pool.goal, lang)} ₴`], [t.progress, `${Math.round(pct)}%`], [t.people, `${entries} / ${pool.maxPlayers}`]].map(([k, v]) => (
            <div key={k}><dt className="pc-kicker">{k}</dt><dd className="nums mt-1.5 text-lg font-semibold text-snow sm:text-2xl">{v}</dd></div>
          ))}
        </dl>
      </div>

      {/* the cell */}
      <div className="relative mt-8 flex items-center">
        <div className="pc-shell min-w-0 flex-1">
          <div className="pc-ticks" aria-hidden>{ticks.map((x) => <span key={x} style={{ left: `${x}%` }}>{x}</span>)}</div>
          <div className="pc-glass" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(raw * 100)} aria-valuetext={`${fmtNum(pool.collected, lang)} ₴ / ${fmtNum(pool.goal, lang)} ₴`}>
            <Energy level={level} surge={surge} />
            <div className="pc-cells" aria-hidden />
            <div className="pc-sheen" aria-hidden />
            <div className="pc-readout">
              <Zap className="size-5 text-gold sm:size-7" aria-hidden />
              <span className="nums display">{Math.round(pct)}<small>%</small></span>
              {full && <em>{t.full}{raw > 1 ? ` · ${t.over} ${Math.round(raw * 100)}%` : ''}</em>}
            </div>
          </div>
          <i className="pc-bolt" style={{ left: 10, top: 10 }} /><i className="pc-bolt" style={{ left: 10, bottom: 10 }} /><i className="pc-bolt" style={{ right: 10, top: 10 }} /><i className="pc-bolt" style={{ right: 10, bottom: 10 }} />
        </div>
        <div className="pc-cap" aria-hidden><span /></div>
      </div>
      <p className="relative mt-3 flex items-center gap-2 text-xs text-mute">
        <span className={cx('size-1.5 rounded-full', pool.source === 'monobank' ? 'bg-win shadow-[0_0_8px_#5ee6a8]' : 'bg-violet')} />
        {pool.source === 'monobank' ? t.live : t.auto}
      </p>

      <div className="pc-note relative mt-5 flex items-start gap-3 px-4 py-3.5 sm:items-center sm:px-5" role="note">
        <MessageSquareText className="mt-0.5 size-5 flex-none text-gold sm:mt-0" aria-hidden />
        <p className="text-sm leading-snug text-snow sm:text-[15px]"><b className="font-bold text-gold">{t.noteTitle}</b> {t.note}</p>
      </div>

      {/* distribution */}
      <ul className="relative mt-8 grid grid-cols-3 border-t border-frost/10 lg:grid-cols-[1.35fr_1fr_1fr_1fr]">
        {pool.shares.map((s, i) => { const a = AWARD[s.key]; return (
          <li key={s.key} className={cx('pc-award relative min-w-0 px-3 pb-1 pt-5 sm:px-6', i > 1 && 'border-l border-frost/10', i === 1 && 'lg:border-l lg:border-frost/10', i > 0 && 'border-t border-frost/10 lg:border-t-0', s.key === 'first' && 'col-span-3 pb-5 lg:col-span-1 lg:pb-1')} style={{ ['--a' as string]: a.c }}>
            <span className="pc-award-bar" aria-hidden />
            <p className="flex flex-wrap items-baseline justify-between gap-x-2"><span className="pc-kicker" style={{ color: a.c }}>{t[s.key]}</span><span className="nums text-xs text-mute">{s.pct}%</span></p>
            <p className={cx('nums display mt-2 font-bold leading-none text-snow', s.key === 'first' ? 'text-4xl sm:text-5xl' : 'text-xl sm:text-3xl')}>{fmtNum(s.amount, lang)}<span className="ml-1 text-[0.55em]" style={{ color: a.c }}>₴</span></p>
            {s.key === 'first' && <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-gold"><Beer className="size-4" />{t.beer}</p>}
            {pool.collected < pool.goal && <p className="nums mt-1.5 text-[11px] text-faint">{fill(t.atGoal, { v: fmtNum(s.atGoal, lang) })}</p>}
          </li>); })}
      </ul>

      {/* coins explainer: players vs spectators */}
      <div className="relative mt-8 border-t border-frost/10 pt-6">
        <p className="pc-kicker">{t.coinsTitle}</p>
        <p className="mt-2 max-w-[75ch] text-sm leading-relaxed text-snow/90">{fill(t.coinsLead, { rate: pool.coinsPerUah })}</p>
        <div className="mt-5 grid gap-6 md:grid-cols-2">
          <div className="flex gap-4">
            <Swords className="mt-1 size-6 flex-none text-violet" aria-hidden />
            <div className="min-w-0">
              <p className="display text-lg font-semibold text-snow">{t.pTitle}</p>
              <p className="mt-1 text-sm text-mute">{fill(t.pLead, { min: pool.entryFee })}</p>
              <p className="nums mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">{[pool.entryFee, pool.entryFee * 2, pool.entryFee * 3].map((u) => <span key={u}><b className="text-gold">{fmtNum(u, lang)} ₴</b> → <b className="text-snow">{fmtNum(Math.floor(u * pool.coinsPerUah), lang)}</b> APC</span>)}</p>
            </div>
          </div>
          {pool.spectatorsEnabled && (
            <div className="flex gap-4">
              <Eye className="mt-1 size-6 flex-none text-frost" aria-hidden />
              <div className="min-w-0">
                <p className="display text-lg font-semibold text-snow">{t.fTitle}</p>
                <p className="mt-1 text-sm text-mute">{fill(t.fLead, { min: pool.spectatorMin })}</p>
                <p className="nums mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">{[pool.spectatorMin, pool.spectatorMin * 2, pool.spectatorMin * 4].map((u) => <span key={u}><b className="text-gold">{fmtNum(u, lang)} ₴</b> → <b className="text-snow">{fmtNum(Math.floor(u * pool.coinsPerUah), lang)}</b> APC</span>)}</p>
                <Link href="/register" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-frost hover:text-snow">{t.fanCta}</Link>
              </div>
            </div>
          )}
        </div>
      </div>

      {pool.spectatorsEnabled && <CharityMeter c={pool.charity} lang={lang} t={t} fanMin={pool.spectatorMin} />}

      {pool.jarUrl && (
        <a href={pool.jarUrl} target="_blank" rel="noreferrer" className="pc-donate relative mt-8 inline-flex h-12 items-center gap-2 px-6 text-sm font-bold text-night">
          <Zap className="size-4" />{fill(t.donate, { fee: pool.entryFee })}
        </a>
      )}
    </section>
  );
}

function CharityMeter({ c, lang, t, fanMin }: { c: PrizePool['charity']; lang: 'uk' | 'en'; t: (typeof T)['uk']; fanMin: number }) {
  const money = useTween(c.collected);
  const pct = c.goal ? Math.min(100, (c.collected / c.goal) * 100) : 0;
  return (
    <div className="pc-charity relative mt-8 p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="pc-kicker flex items-center gap-2 !text-win"><HeartHandshake className="size-4" aria-hidden />{t.charityTitle}</p>
          <p className="mt-1.5 max-w-[60ch] text-sm text-mute">{fill(t.charityLead, { name: c.name })}</p>
        </div>
        <p className="nums text-right"><span className="display text-3xl font-bold text-snow sm:text-4xl">{fmtNum(Math.round(money), lang)}</span><span className="ml-1 text-lg text-win">₴</span><span className="ml-2 text-sm text-mute">{t.charityOf} {fmtNum(c.goal, lang)} ₴</span></p>
      </div>
      <div className="pc-charity-track mt-4" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label={t.charityTitle}>
        <div className="pc-charity-fill" style={{ width: `${Math.max(pct, c.collected ? 2 : 0)}%` }}><span className="pc-charity-glint" /></div>
        {[25, 50, 75].map((x) => <i key={x} className="pc-charity-tick" style={{ left: `${x}%` }} aria-hidden />)}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-mute">
        <span className="flex items-center gap-2"><span className={cx('size-1.5 rounded-full', c.source === 'monobank' ? 'bg-win shadow-[0_0_8px_#5ee6a8]' : 'bg-violet')} />{c.source === 'monobank' ? t.charityLive : t.auto}{c.donors > 0 && <> · {fill(t.donors, { n: c.donors })}</>}</span>
        <span className="nums">{Math.round(pct)}%</span>
      </div>
      {c.jarUrl && <a href={c.jarUrl} target="_blank" rel="noreferrer" className="pc-charity-btn mt-5 inline-flex h-11 items-center gap-2 px-5 text-sm font-bold text-night"><HeartHandshake className="size-4" />{fill(t.charityDonate, { min: fanMin })}</a>}
    </div>
  );
}
