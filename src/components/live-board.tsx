'use client';
// Live score strip for a match in play. Polls the server every few seconds; when the score or the
// open/closed state changes it refreshes the page so odds and bet buttons follow the game.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ExternalLink, Radio } from 'lucide-react';
import { useI18n } from './providers';
import { cx } from './ui/basic';

export type LiveBoardView = {
  active: boolean; mapIndex: number; mapsA: number; mapsB: number; a: number; b: number; mapName: string | null;
  reason: 'ok' | 'disabled' | 'paused' | 'stale' | 'decisive' | 'over' | 'none'; mapOpen: boolean; matchOpen: boolean; url: string | null;
};

export function LiveBoard({ matchId, initial, stamp, fetchedAt, bo, tagA, tagB, pollMs = 10000 }: { matchId: string; initial: LiveBoardView; stamp: string; fetchedAt: string | null; bo: number; tagA: string; tagB: string; pollMs?: number }) {
  const { t, f } = useI18n();
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [seen, setSeen] = useState(fetchedAt);
  const [now, setNow] = useState(() => Date.now());
  const last = useRef(stamp);
  useEffect(() => { setV(initial); last.current = stamp; }, [initial, stamp]);
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(`/api/matches/${matchId}/live`, { cache: 'no-store' });
        if (!r.ok || stop) return;
        const j = await r.json();
        setV(j.live); setSeen(j.fetchedAt);
        if (j.stamp !== last.current) { last.current = j.stamp; router.refresh(); }
      } catch { /* network hiccup: try again on the next tick */ }
    };
    const id = setInterval(tick, pollMs);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    tick();
    return () => { stop = true; clearInterval(id); clearInterval(clock); };
  }, [matchId, pollMs, router]);

  if (!v.active) return null;
  const ago = seen ? Math.max(0, Math.round((now - new Date(seen).getTime()) / 1000)) : null;
  const state = v.reason === 'ok' ? (v.mapOpen ? t.matches.live.open : t.matches.live.locked) : (t.matches.live as Record<string, string>)[v.reason] ?? '';
  const good = v.reason === 'ok' && v.mapOpen;
  return (
    <div className="mx-auto mt-6 max-w-md rounded-[14px] border border-loss/30 bg-loss/[0.06] p-4 text-center">
      <p className="flex items-center justify-center gap-2 text-xs font-bold tracking-wide text-loss"><Radio className="size-3.5 animate-pulse" />{t.matches.live.title}{bo > 1 && <span className="text-mute">· {f(t.matches.live.map, { n: v.mapIndex + 1 })}{v.mapName ? ` (${v.mapName})` : ''}</span>}{bo === 1 && v.mapName && <span className="text-mute">· {v.mapName}</span>}</p>
      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <span className="truncate text-right text-sm text-mute">{tagA}{bo > 1 && <b className="nums ml-2 text-snow">{v.mapsA}</b>}</span>
        <span className="nums display text-4xl font-bold" aria-live="polite">{v.a}<span className="mx-1 text-faint">:</span>{v.b}</span>
        <span className="truncate text-left text-sm text-mute">{bo > 1 && <b className="nums mr-2 text-snow">{v.mapsB}</b>}{tagB}</span>
      </div>
      <p className={cx('mt-2 text-xs', good ? 'text-win' : 'text-gold')}>{state}{ago != null && <span className="text-faint"> · {f(t.matches.live.updated, { s: ago })}</span>}</p>
      {v.url && <a href={v.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-violet hover:underline">{t.matches.live.watch}<ExternalLink className="size-3" /></a>}
    </div>
  );
}
