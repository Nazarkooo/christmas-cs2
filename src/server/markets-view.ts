import 'server-only';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import type { Dict } from '@/i18n/dict';
import { format } from '@/i18n/dict';
import type { MarketDef } from '@/components/predict';
import { marketsFor } from './predictions';
import type { League } from './views';
import type { MatchFull } from './tournament/data';

export async function myPredictions(userId: string | undefined, tournamentId: string) {
  if (!userId) return [];
  return db.select().from(schema.predictions).where(and(eq(schema.predictions.userId, userId), eq(schema.predictions.tournamentId, tournamentId)));
}

export function matchMarketDefs(L: League, m: MatchFull, t: Dict, mine: (typeof schema.predictions.$inferSelect)[]): MarketDef[] {
  const mk = marketsFor(L.data, L.forms, m, L.settings);
  if (!mk) return [];
  const name = (id: string) => L.teamById.get(id)?.name ?? '?';
  const inPlay = !!mk.live;
  const pick = (market: string, mapOrder: number, live: boolean) => {
    const p = mine.find((x) => x.matchId === m.id && x.market === market && x.mapOrder === mapOrder && x.live === live);
    return p ? { selection: p.selection, stake: p.stake, odds: p.odds, status: p.status } : null;
  };
  // In play the slot shows the live bet; a pre-match bet on the same market is listed under it.
  const my = (market: string, mapOrder = 0) => pick(market, mapOrder, inPlay);
  const earlier = (market: string, mapOrder = 0) => (inPlay ? pick(market, mapOrder, false) : null);
  const matchLabel = `${name(m.teamAId ?? '')} – ${name(m.teamBId ?? '')}`;
  const defs: MarketDef[] = [
    { key: `${m.id}:w`, title: t.predict.winner, market: 'MATCH_WINNER', matchId: m.id, matchLabel, open: mk.winnerOpen, live: inPlay, result: m.result?.winnerId ?? null, mine: my('MATCH_WINNER'), earlier: earlier('MATCH_WINNER'), options: mk.winner.map((o) => ({ ...o, label: name(o.selection) })) },
  ];
  if (mk.exactScore.length) defs.push({ key: `${m.id}:e`, title: t.predict.exact, market: 'EXACT_SCORE', matchId: m.id, matchLabel, open: mk.open, mine: my('EXACT_SCORE'), options: mk.exactScore.map((o) => { const [a, b] = o.selection.split('-').map(Number); const tag = (id: string | null) => L.teamById.get(id ?? '')?.tag ?? '?'; return { ...o, label: a > b ? `${tag(m.teamAId)} ${a}-${b}` : `${tag(m.teamBId)} ${b}-${a}` }; }) });
  if (m.bo > 1) for (const mp of mk.maps) {
    defs.push({ key: `${m.id}:m${mp.mapOrder}`, title: format(t.predict.map, { n: mp.mapOrder }) + (mp.mapName ? ` (${mp.mapName})` : ''), market: 'MAP_WINNER', matchId: m.id, matchLabel, mapOrder: mp.mapOrder, open: !!mk.mapOpen[mp.mapOrder], live: inPlay && mp.mapOrder === (mk.live?.mapIndex ?? -2) + 1, mine: my('MAP_WINNER', mp.mapOrder), earlier: earlier('MAP_WINNER', mp.mapOrder), options: mp.options.map((o) => ({ ...o, label: name(o.selection) })) });
  }
  for (const pr of mk.props) {
    const mineP = mine.find((x) => x.propId === pr.id);
    defs.push({ key: `${m.id}:p:${pr.id}`, title: `${t.predict.props}: ${t.predict.yes === 'Так' ? pr.titleUk : pr.titleEn}`, market: 'PROP', matchId: m.id, matchLabel, propId: pr.id, result: pr.result,
      open: mk.open && !pr.result, mine: mineP ? { selection: mineP.selection, stake: mineP.stake, odds: mineP.odds, status: mineP.status } : null,
      options: pr.options.map((o) => ({ selection: o.selection, label: o.selection === 'YES' ? t.predict.yes : t.predict.no, odds: o.odds, prob: 1 / o.odds })) });
  }
  return defs;
}
