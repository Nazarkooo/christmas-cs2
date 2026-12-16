'use client';
// Prediction markets with live odds, stake input and a confirmation dialog.
import { useRouter } from 'next/navigation';
import { Check, Coins, Layers, Lock } from 'lucide-react';
import { slip } from '@/lib/express-store';
import { useState } from 'react';
import { act, ApiError } from '@/lib/client';
import { fmtNum } from '@/lib/format';
import { useI18n, useToast } from './providers';
import { Button, cx } from './ui/basic';
import { burstConfetti, Input, Modal } from './ui/interactive';

export type Option = { selection: string; label: string; odds: number; prob: number };
export type MarketDef = { key: string; title: string; market: 'MATCH_WINNER' | 'EXACT_SCORE' | 'MAP_WINNER' | 'CHAMPION' | 'PROP'; matchId: string | null; mapOrder?: number; propId?: string; matchLabel?: string; result?: string | null; options: Option[]; open: boolean; live?: boolean; mine?: { selection: string; stake: number; odds: string; status: string } | null; earlier?: { selection: string; stake: number; odds: string; status: string } | null };

export function Markets({ markets, balance, limits, compact }: { markets: MarketDef[]; balance: number | null; limits: { min: number; max: number }; compact?: boolean }) {
  const { t, f, lang } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [pick, setPick] = useState<{ m: MarketDef; o: Option } | null>(null);
  const [stake, setStake] = useState(Math.min(200, limits.max));
  const [busy, setBusy] = useState(false);
  const payout = pick ? Math.floor(stake * pick.o.odds) : 0;
  const place = async () => {
    if (!pick) return;
    setBusy(true);
    try {
      await act('prediction.place', { matchId: pick.m.matchId, market: pick.m.market, mapOrder: pick.m.mapOrder, propId: pick.m.propId, selection: pick.o.selection, stake, expectedOdds: pick.o.odds });
      toast('ok', t.predict.placed); burstConfetti(); setPick(null); router.refresh();
    } catch (e) {
      const err = e as ApiError;
      toast('error', err.message);
      if (err.code === 'odds_changed') { setPick(null); router.refresh(); }
    } finally { setBusy(false); }
  };
  return (
    <div className={cx('grid gap-3', !compact && 'sm:grid-cols-2')}>
      {markets.map((m) => (
        <div key={m.key} className="tile p-3">
          <div className="mb-2 flex items-center justify-between gap-2 text-xs text-mute">
            <span className="flex items-center gap-1.5">{m.live && <span className="rounded bg-loss/20 px-1.5 py-px text-[10px] font-bold text-loss">LIVE</span>}{m.title}</span>{m.result === 'VOID' ? <span>{t.predict.void}</span> : !m.open && !m.result && <span className="inline-flex items-center gap-1"><Lock className="size-3" />{t.predict.closed}</span>}
          </div>
          <div className={cx('grid gap-1.5', m.options.length > 2 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2')}>
            {m.options.map((o) => {
              const mine = m.mine?.selection === o.selection;
              const won = !!m.result && m.result === o.selection;
              return (
                <button key={o.selection} disabled={!m.open || !!m.mine || balance == null} onClick={() => setPick({ m, o })}
                  className={cx('flex items-center justify-between gap-2 rounded-[8px] border px-2.5 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed',
                    won ? 'border-win/60 bg-win/10' : mine ? 'border-gold/60 bg-gold/10' : 'border-frost/10 bg-night/40 enabled:hover:border-violet/60 enabled:hover:bg-violet/10', !m.open && !mine && !won && 'opacity-50')}>
                  <span className="flex min-w-0 items-center gap-1.5 truncate">{won && <Check className="size-3.5 flex-none text-win" />}{o.label}</span>
                  <span className={cx('nums font-semibold', mine ? 'text-gold' : 'text-violet')}>{o.odds.toFixed(2)}</span>
                </button>
              );
            })}
          </div>
          {m.earlier && <p className="mt-2 text-xs text-faint">{t.predict.prematch}: <span className="nums">{m.options.find((o) => o.selection === m.earlier!.selection)?.label ?? ''} · {fmtNum(m.earlier.stake, lang)} APC @ {Number(m.earlier.odds).toFixed(2)}</span></p>}
          {m.mine && <p className="mt-2 text-xs text-mute">{t.predict.yourPick}: <span className="nums text-snow">{fmtNum(m.mine.stake, lang)} APC @ {Number(m.mine.odds).toFixed(2)}</span> · {(t.status as Record<string, string>)[m.mine.status]}</p>}
        </div>
      ))}
      <Modal open={!!pick} onClose={() => setPick(null)} title={t.predict.confirmTitle}
        footer={<><Button variant="quiet" onClick={() => setPick(null)}>{t.common.cancel}</Button>
          {pick && pick.m.matchId && pick.m.market !== 'CHAMPION' && !pick.m.live && <Button variant="ghost" onClick={() => {
            const r = slip.add({ key: `${pick.m.key}:${pick.o.selection}`, matchId: pick.m.matchId!, market: pick.m.market as 'MATCH_WINNER', mapOrder: pick.m.mapOrder, propId: pick.m.propId, selection: pick.o.selection, odds: pick.o.odds, title: `${pick.m.matchLabel ?? ''} · ${pick.m.title}`, pick: pick.o.label });
            toast(r === 'full' ? 'error' : 'ok', r === 'added' ? t.express.added : r === 'replaced' ? t.express.replaced : t.express.full); setPick(null);
          }}><Layers className="size-4" />{t.express.add}</Button>}<Button variant="gold" disabled={busy || stake < limits.min || stake > limits.max || (balance ?? 0) < stake} onClick={place}><Coins className="size-4" />{t.predict.place}</Button></>}>
        {pick && (
          <div className="space-y-4">
            <div className="tile flex items-center justify-between px-3 py-2.5"><span className="text-sm">{pick.m.title}: <b>{pick.o.label}</b></span><span className="nums text-lg font-semibold text-violet">{pick.o.odds.toFixed(2)}</span></div>
            <div>
              <label className="mb-1.5 block text-[13px] font-medium" htmlFor="stake">{t.predict.stake}</label>
              <div className="flex gap-2">
                <Input id="stake" type="number" inputMode="numeric" min={limits.min} max={limits.max} value={stake} onChange={(e) => setStake(Math.floor(Number(e.target.value) || 0))} />
                {[50, 100, 250, 500].filter((x) => x <= limits.max).map((x) => <Button key={x} size="sm" variant="ghost" className="h-10" onClick={() => setStake(x)}>{x}</Button>)}
              </div>
              <p className="mt-1 text-xs text-faint">{f(t.predict.limits, { min: limits.min, max: limits.max })} · {t.coins.balance}: {fmtNum(balance ?? 0, lang)}</p>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="tile p-3"><dt className="text-xs text-mute">{t.predict.payout}</dt><dd className="nums text-lg text-gold">{fmtNum(payout, lang)} APC</dd></div>
              <div className="tile p-3"><dt className="text-xs text-mute">{t.predict.profit}</dt><dd className="nums text-lg text-win">+{fmtNum(Math.max(0, payout - stake), lang)} APC</dd></div>
            </dl>
            <p className="text-xs text-mute">{f(t.predict.confirmText, { stake, pick: pick.o.label, odds: pick.o.odds.toFixed(2), payout })} {pick.m.live ? t.predict.liveLocks : t.predict.locks}.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
