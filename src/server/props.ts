// Fun Yes/No markets per match, bookmaker style. Odds are fixed per market (admins can edit them).
import { and, eq, inArray, isNull, lt } from 'drizzle-orm';
import { db, schema, type Tx } from '@/db';
import { audit, type Actor } from './audit';
import { fail } from './errors';
import { settlePrediction } from './predictions';
import { settleExpressLegsForProp } from './express';

// `auto`: how the market settles. 'manual' = admins enter the map events (knife / Zeus counts per map);
// everything else is computed from the imported FastCup statistics and round history.
export const DEFAULT_PROPS: { key: string; titleEn: string; titleUk: string; yes: number; no: number; auto: string }[] = [
  { key: 'ace', titleEn: 'Someone gets an ace (5 kills in a round)', titleUk: 'Хтось зробить ейс (5 кілів за раунд)', yes: 3.4, no: 1.28, auto: 'stats' },
  { key: 'quad', titleEn: 'Someone gets a 4K or an ace', titleUk: 'Хтось зробить 4K або ейс', yes: 1.6, no: 2.25, auto: 'stats' },
  { key: 'bigfrag', titleEn: 'Someone drops 25+ kills on a map', titleUk: 'Хтось наб’є 25+ кілів на мапі', yes: 2.1, no: 1.68, auto: 'stats' },
  { key: 'adr', titleEn: 'Someone deals 120+ ADR on a map', titleUk: 'Хтось видасть 120+ ADR на мапі', yes: 2.6, no: 1.45, auto: 'stats' },
  { key: 'headshots', titleEn: 'Headshot machine: 70%+ HS (10+ kills)', titleUk: 'Хедшот-машина: хтось вийде з HS 70%+ (від 10 кілів)', yes: 1.9, no: 1.85, auto: 'stats' },
  { key: 'shame', titleEn: 'Shame: someone ends a map with 5 kills or fewer', titleUk: 'Ганьба: хтось закінчить мапу з 5 кілами або менше', yes: 1.45, no: 2.6, auto: 'stats' },
  { key: 'passenger', titleEn: 'Passenger: a map winner finishes with negative K/D', titleUk: 'Пасажир: хтось із переможців мапи піде в мінус по K/D', yes: 1.35, no: 3.0, auto: 'stats' },
  { key: 'overtime', titleEn: 'The match goes to overtime', titleUk: 'Матч дійде до овертайму', yes: 4.0, no: 1.2, auto: 'score' },
  { key: 'close', titleEn: 'Nail-biter: a map ends 13:11 or in overtime', titleUk: 'Нерви: мапа закінчиться 13:11 або в овертаймі', yes: 2.8, no: 1.4, auto: 'score' },
  { key: 'blowout', titleEn: 'Blowout: a map ends 13:5 or worse', titleUk: 'Розгром: мапа закінчиться 13:5 або ще гірше', yes: 2.3, no: 1.6, auto: 'score' },
  { key: 'zero', titleEn: 'Clean sheet: a map ends 13:0', titleUk: 'Сухар: мапа закінчиться 13:0', yes: 12.0, no: 1.03, auto: 'score' },
  { key: 'pistols', titleEn: 'One team wins both pistol rounds of a map', titleUk: 'Одна команда виграє обидві пістолетки на мапі', yes: 1.9, no: 1.9, auto: 'rounds' },
  { key: 'defuse', titleEn: 'Sappers: the bomb is defused 3+ times', titleUk: 'Сапери: бомбу знешкодять 3+ рази за матч', yes: 2.2, no: 1.65, auto: 'rounds' },
  { key: 'knife', titleEn: 'Someone gets a knife kill', titleUk: 'Когось заріжуть ножем', yes: 3.2, no: 1.3, auto: 'manual' },
  { key: 'zeus', titleEn: 'Someone gets a Zeus kill', titleUk: 'Хтось уб’є з Zeus', yes: 2.7, no: 1.42, auto: 'manual' },
];

export async function addDefaultProps(tx: Tx, matchId: string) {
  for (const p of DEFAULT_PROPS) {
    await tx.insert(schema.matchProps).values({ matchId, key: p.key, titleEn: p.titleEn, titleUk: p.titleUk, oddsYes: p.yes.toFixed(2), oddsNo: p.no.toFixed(2), auto: p.auto })
      .onConflictDoNothing();
  }
}

async function settleProp(tx: Tx, actor: Actor, prop: typeof schema.matchProps.$inferSelect, result: 'YES' | 'NO' | 'VOID') {
  await tx.update(schema.matchProps).set({ result, settledAt: new Date() }).where(eq(schema.matchProps.id, prop.id));
  const open = await tx.select().from(schema.predictions).where(and(eq(schema.predictions.propId, prop.id), eq(schema.predictions.status, 'OPEN')));
  for (const p of open) {
    const outcome = result === 'VOID' ? 'REFUNDED' : p.selection === result ? 'WON' : 'LOST';
    await settlePrediction(tx, actor, p, outcome, `${prop.titleEn}: ${result}`);
  }
  await settleExpressLegsForProp(tx, actor, prop.id, result);
}

// Automatic results from imported statistics. Data that cannot exist (manual map without stats, no round history)
// refunds the market; knife / Zeus wait for the admin's map events (refunded by the daily cron after 24 h).
export function propOutcome(key: string, maps: (typeof schema.matchMaps.$inferSelect)[], stats: (typeof schema.playerMatchStats.$inferSelect)[]): 'YES' | 'NO' | 'VOID' | null {
  const played = maps.filter((m) => m.source !== 'FORFEIT');
  if (!played.length) return 'VOID';
  const loserScore = (m: { scoreA: number; scoreB: number }) => Math.min(m.scoreA, m.scoreB);
  const ot = (m: { scoreA: number; scoreB: number }) => m.scoreA + m.scoreB > 24;
  const yn = (b: boolean) => (b ? 'YES' : 'NO');
  switch (key) {
    case 'overtime': return yn(played.some(ot));
    case 'close': return yn(played.some((m) => ot(m) || (Math.max(m.scoreA, m.scoreB) === 13 && loserScore(m) === 11)));
    case 'blowout': return yn(played.some((m) => !ot(m) && loserScore(m) <= 5));
    case 'zero': return yn(played.some((m) => loserScore(m) === 0));
  }
  if (['ace', 'quad', 'bigfrag', 'adr', 'headshots', 'shame', 'passenger'].includes(key)) {
    const withStats = played.filter((m) => stats.some((s) => s.mapId === m.id));
    if (withStats.length < played.length) {
      // Partial data: a YES on the maps we have still counts, otherwise refund.
      const r = statOutcome(key, withStats, stats); return r === 'YES' ? 'YES' : 'VOID';
    }
    return statOutcome(key, played, stats);
  }
  if (key === 'pistols' || key === 'defuse') {
    if (played.some((m) => !m.rounds.length)) return 'VOID';
    if (key === 'pistols') return yn(played.some((m) => m.rounds.length >= 13 && m.rounds[0].winner === m.rounds[12].winner));
    return yn(played.reduce((n, m) => n + m.rounds.filter((r) => r.reason === 'defuse').length, 0) >= 3);
  }
  if (key === 'knife' || key === 'zeus') {
    const ev = key === 'knife' ? 'knifeKills' : 'zeusKills';
    if (played.some((m) => (m[ev] ?? 0) > 0)) return 'YES';
    if (played.every((m) => m[ev] != null)) return 'NO';
    return null;
  }
  return null; // custom markets: admin decides
}

function statOutcome(key: string, maps: (typeof schema.matchMaps.$inferSelect)[], stats: (typeof schema.playerMatchStats.$inferSelect)[]): 'YES' | 'NO' | 'VOID' {
  const rows = stats.filter((s) => maps.some((m) => m.id === s.mapId));
  if (!rows.length) return 'VOID';
  const yn = (b: boolean) => (b ? 'YES' : 'NO');
  switch (key) {
    case 'ace': return rows.every((s) => s.multiKills) ? yn(rows.some((s) => (s.multiKills ?? [0])[0] > 0)) : 'VOID';
    case 'quad': return rows.every((s) => s.multiKills) ? yn(rows.some((s) => (s.multiKills ?? [0, 0])[0] + (s.multiKills ?? [0, 0])[1] > 0)) : 'VOID';
    case 'bigfrag': return yn(rows.some((s) => s.kills >= 25));
    case 'adr': return yn(rows.some((s) => s.adr >= 120));
    case 'headshots': return yn(rows.some((s) => s.kills >= 10 && s.hsPct >= 70));
    case 'shame': return yn(rows.some((s) => s.kills <= 5));
    case 'passenger': return yn(rows.some((s) => { const m = maps.find((x) => x.id === s.mapId)!; const won = (s.side === 'A') === (m.scoreA > m.scoreB); return won && s.kills < s.deaths; }));
  }
  return 'VOID';
}

export async function autoSettleProps(tx: Tx, actor: Actor, matchId: string) {
  const props = await tx.select().from(schema.matchProps).where(and(eq(schema.matchProps.matchId, matchId), isNull(schema.matchProps.result)));
  const maps = await tx.select().from(schema.matchMaps).where(eq(schema.matchMaps.matchId, matchId));
  const stats = await tx.select().from(schema.playerMatchStats).where(eq(schema.playerMatchStats.matchId, matchId));
  for (const p of props) {
    const r = propOutcome(p.key, maps, stats);
    if (r) await settleProp(tx, actor, p, r);
  }
}

export async function resolveProp(actor: Actor, propId: string, result: 'YES' | 'NO' | 'VOID') {
  await db.transaction(async (tx) => {
    const [p] = await tx.select().from(schema.matchProps).where(eq(schema.matchProps.id, propId)).for('update');
    if (!p) fail(404, 'not_found');
    if (p.result) fail(400, 'already_confirmed');
    const [m] = await tx.select().from(schema.matches).where(eq(schema.matches.id, p.matchId));
    if (result !== 'VOID' && m.status !== 'COMPLETED') fail(400, 'not_confirmed');
    await settleProp(tx, actor, p, result);
    await audit(tx, actor, 'prop.resolve', 'match', p.matchId, { prop: p.key }, { result });
  });
}

export async function saveProp(actor: Actor, input: { id?: string | null; matchId: string; titleEn: string; titleUk: string; oddsYes: number; oddsNo: number }) {
  await db.transaction(async (tx) => {
    if (input.id) {
      const [p] = await tx.select().from(schema.matchProps).where(eq(schema.matchProps.id, input.id));
      if (!p) fail(404, 'not_found');
      if (p.result) fail(400, 'already_confirmed');
      await tx.update(schema.matchProps).set({ titleEn: input.titleEn, titleUk: input.titleUk, oddsYes: input.oddsYes.toFixed(2), oddsNo: input.oddsNo.toFixed(2) }).where(eq(schema.matchProps.id, input.id));
      await audit(tx, actor, 'prop.update', 'match', p.matchId, p, input);
    } else {
      const key = `custom-${Date.now().toString(36)}`;
      await tx.insert(schema.matchProps).values({ matchId: input.matchId, key, titleEn: input.titleEn, titleUk: input.titleUk, oddsYes: input.oddsYes.toFixed(2), oddsNo: input.oddsNo.toFixed(2) });
      await audit(tx, actor, 'prop.create', 'match', input.matchId, null, input);
    }
  });
}

/** Admin enters (or corrects) the weapon events of a map; open fun bets settle by themselves once the match is confirmed. */
export async function setMapEvents(actor: Actor, mapId: string, ev: { knifeKills: number | null; zeusKills: number | null; fireKills?: number | null }) {
  await db.transaction(async (tx) => {
    const [map] = await tx.select().from(schema.matchMaps).where(eq(schema.matchMaps.id, mapId)).for('update');
    if (!map) fail(404, 'not_found');
    await tx.update(schema.matchMaps).set(ev).where(eq(schema.matchMaps.id, mapId));
    await audit(tx, actor, 'match.map_events', 'match', map.matchId, { knifeKills: map.knifeKills, zeusKills: map.zeusKills, fireKills: map.fireKills }, ev);
    const [m] = await tx.select().from(schema.matches).where(eq(schema.matches.id, map.matchId));
    if (m.status === 'COMPLETED') await autoSettleProps(tx, actor, m.id);
  });
}

/** Safety net: knife / Zeus bets with no data 24 h after the match is confirmed are refunded, so nothing hangs. */
export async function voidStaleProps(actor: Actor, olderThanMs = 24 * 3600e3) {
  const cutoff = new Date(Date.now() - olderThanMs);
  return db.transaction(async (tx) => {
    const done = await tx.select({ id: schema.matches.id }).from(schema.matches).where(and(eq(schema.matches.status, 'COMPLETED'), lt(schema.matches.completedAt, cutoff)));
    if (!done.length) return 0;
    const stale = await tx.select().from(schema.matchProps).where(and(inArray(schema.matchProps.matchId, done.map((d) => d.id)), isNull(schema.matchProps.result), inArray(schema.matchProps.key, ['knife', 'zeus'])));
    for (const p of stale) { await autoSettleProps(tx, actor, p.matchId); }
    const still = await tx.select().from(schema.matchProps).where(and(inArray(schema.matchProps.id, stale.map((p) => p.id).concat('')), isNull(schema.matchProps.result)));
    for (const p of still) await settleProp(tx, actor, p, 'VOID');
    return still.length;
  });
}
