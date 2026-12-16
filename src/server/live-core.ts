// In-play state derived from a match's live score. Pure: no database, safe to use anywhere on the server.
import type { LiveState } from '@/db/schema';
import { roundsToWin } from './odds';
import type { SiteSettings } from './settings';
import type { MatchFull } from './tournament/data';

export type LiveView = {
  active: boolean;          // match is in play and has a live score
  fresh: boolean;           // score was read recently enough to take bets on it
  paused: boolean;
  mapIndex: number;         // 0-based map currently being played
  mapsA: number; mapsB: number;
  a: number; b: number;     // rounds on the current map
  mapName: string | null;
  need: number;             // maps needed to win the series
  seriesOver: boolean;
  mapOpen: boolean;         // live bets on the current map are open
  matchOpen: boolean;       // live bets on the match winner are open
  reason: 'ok' | 'disabled' | 'paused' | 'stale' | 'decisive' | 'over' | 'none';
  updatedAt: string | null;
  source: LiveState['source'] | null;
  url: string | null;
};

/** Closed when one side needs at most `closeAt` rounds to take the map — unless the score is level (incl. overtime). */
export function mapLocked(a: number, b: number, closeAt: number) {
  if (a === b) return false;
  const n = roundsToWin(a, b);
  return Math.min(n.a, n.b) <= closeAt;
}

export function liveView(m: Pick<MatchFull, 'status' | 'bo' | 'live' | 'maps' | 'teamAId' | 'teamBId'>, s: SiteSettings, now = Date.now()): LiveView {
  const L = m.live;
  const need = Math.floor(m.bo / 2) + 1;
  const base: LiveView = { active: false, fresh: false, paused: !!L?.paused, mapIndex: 0, mapsA: 0, mapsB: 0, a: 0, b: 0, mapName: null, need, seriesOver: false, mapOpen: false, matchOpen: false, reason: 'none', updatedAt: L?.updatedAt ?? null, source: L?.source ?? null, url: L?.url ?? null };
  if (m.status !== 'LIVE' || !L || !m.teamAId || !m.teamBId) return base;
  const maps = L.maps.length ? L.maps : [{ a: 0, b: 0, finished: false }];
  let mapsA = 0, mapsB = 0;
  for (const mp of maps) if (mp.finished) { if (mp.a > mp.b) mapsA++; else if (mp.b > mp.a) mapsB++; }
  const seriesOver = mapsA >= need || mapsB >= need;
  let idx = maps.findIndex((mp) => !mp.finished);
  const cur = idx >= 0 ? maps[idx] : { a: 0, b: 0, finished: false, name: null };
  if (idx < 0) idx = maps.length; // next map has not shown up yet: 0:0
  const planned = m.maps.find((x) => x.order === idx + 1)?.mapName ?? null;
  const stamp = L.source === 'FASTCUP' ? L.fetchedAt : L.updatedAt;
  const ageS = stamp ? (now - new Date(stamp).getTime()) / 1000 : Infinity;
  // Admin-entered scores stay usable longer: someone is typing them in by hand.
  const fresh = ageS <= (L.source === 'FASTCUP' ? s.liveBetting.staleSeconds : s.liveBetting.staleSeconds * 4);
  const v: LiveView = { ...base, active: true, fresh, mapIndex: idx, mapsA, mapsB, a: cur.a, b: cur.b, mapName: ('name' in cur && cur.name) || planned, seriesOver };
  const gate: LiveView['reason'] = !s.features.predictions || s.predictionsPaused || !s.liveBetting.enabled ? 'disabled' : L.paused ? 'paused' : seriesOver ? 'over' : !fresh ? 'stale' : 'ok';
  if (gate !== 'ok') return { ...v, reason: gate };
  const locked = mapLocked(cur.a, cur.b, s.liveBetting.closeAt);
  const deciding = mapsA + 1 >= need || mapsB + 1 >= need;
  v.mapOpen = !locked;
  // Match winner stays open on early maps of a series; on a map that can end the match it follows the map rule.
  v.matchOpen = !(deciding && locked);
  v.reason = v.matchOpen ? 'ok' : 'decisive';
  return v;
}
