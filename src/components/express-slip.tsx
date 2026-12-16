'use client';
// Floating express slip: shows the picked events, combined odds and places the express bet.
import { useRouter } from 'next/navigation';
import { Coins, Layers, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { act, ApiError } from '@/lib/client';
import { slip, useSlip } from '@/lib/express-store';
import { fmtNum } from '@/lib/format';
import { useI18n, useToast } from './providers';
import { Button, cx } from './ui/basic';
import { burstConfetti, Input } from './ui/interactive';

export function ExpressSlip({ balance, limits }: { balance: number; limits: { min: number; max: number } }) {
  const { t, lang } = useI18n();
  const x = t.express;
  const legs = useSlip();
  const toast = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [stake, setStake] = useState(100);
  const [busy, setBusy] = useState(false);
  if (!legs.length) return null;
  const odds = Math.min(100, Math.round(legs.reduce((a, l) => a * l.odds, 1) * 100) / 100);
  const payout = Math.floor(stake * odds);
  const ready = legs.length >= 2 && stake >= limits.min && stake <= limits.max && stake <= balance;
  const place = async () => {
    setBusy(true);
    try {
      await act('express.place', { stake, legs: legs.map((l) => ({ matchId: l.matchId, market: l.market, mapOrder: l.mapOrder, propId: l.propId, selection: l.selection, expectedOdds: l.odds, title: l.title, pick: l.pick })) });
      toast('ok', x.placed); burstConfetti(); slip.clear(); setOpen(false); router.refresh();
    } catch (e) { const err = e as ApiError; toast('error', err.message); if (err.code === 'odds_changed' || err.code === 'market_closed') router.refresh(); } finally { setBusy(false); }
  };
  return (
    <div className="fixed bottom-4 right-4 z-[60] w-[min(380px,calc(100vw-2rem))]">
      {open ? (
        <div className="panel panel-frost overflow-hidden shadow-[0_30px_60px_-20px_rgb(0_0_0/0.8)]">
          <div className="flex items-center justify-between border-b border-frost/[0.07] px-4 py-3">
            <p className="flex items-center gap-2 font-semibold"><Layers className="size-4 text-violet" />{x.title} <span className="text-mute">· {legs.length}</span></p>
            <button onClick={() => setOpen(false)} className="rounded p-1 text-mute hover:text-snow" aria-label={t.common.close}><X className="size-4" /></button>
          </div>
          <ul className="max-h-[40vh] divide-y divide-frost/[0.06] overflow-y-auto">
            {legs.map((l) => (
              <li key={l.key} className="flex items-start gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1"><p className="truncate text-xs text-mute">{l.title}</p><p className="truncate text-sm font-medium">{l.pick}</p></div>
                <span className="nums pt-3 text-sm font-semibold text-violet">{l.odds.toFixed(2)}</span>
                <button onClick={() => slip.remove(l.key)} className="mt-2.5 rounded p-1 text-faint hover:text-loss" aria-label={t.common.delete}><Trash2 className="size-3.5" /></button>
              </li>
            ))}
          </ul>
          <div className="space-y-3 border-t border-frost/[0.07] px-4 py-3">
            {legs.length < 2 && <p className="text-xs text-gold">{x.needTwo}</p>}
            <p className="text-[11px] text-faint">{x.rule}</p>
            <div className="flex gap-2">
              <Input aria-label={t.predict.stake} type="number" inputMode="numeric" min={limits.min} max={limits.max} value={stake} onChange={(e) => setStake(Math.floor(Number(e.target.value) || 0))} />
              {[50, 100, 250].map((v) => <Button key={v} size="sm" variant="ghost" className="h-10" onClick={() => setStake(v)}>{v}</Button>)}
            </div>
            <div className="flex items-end justify-between text-sm">
              <span className="text-mute">{x.total} <b className="nums text-violet">{odds.toFixed(2)}</b></span>
              <span className="text-right text-mute">{t.predict.payout}<br /><b className="nums text-lg text-gold">{fmtNum(payout, lang)} APC</b></span>
            </div>
            <Button variant="gold" className="w-full" disabled={!ready || busy} onClick={place}><Coins className="size-4" />{x.place}</Button>
          </div>
        </div>
      ) : (
        <button onClick={() => setOpen(true)} className={cx('ml-auto flex items-center gap-3 rounded-full border border-violet/50 bg-[#1a1236]/95 px-4 py-2.5 text-sm shadow-[0_10px_40px_-10px_rgb(121_60_255/0.8)] backdrop-blur')}>
          <Layers className="size-4 text-violet" /><span className="font-semibold">{x.title}</span><span className="text-mute">{legs.length}</span><span className="nums font-semibold text-gold">{odds.toFixed(2)}</span>
        </button>
      )}
    </div>
  );
}
