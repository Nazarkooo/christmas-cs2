// Fun Yes/No markets per match, bookmaker style. Odds are fixed per market (admins can edit them).
import { and, eq, inArray, isNull, lt } from 'drizzle-orm';
import { db, schema, type Tx } from '@/db';
import { audit, type Actor } from './audit';
import { fail } from './errors';
import { settlePrediction } from './predictions';

export const DEFAULT_PROPS: { key: string; titleEn: string; titleUk: string; yes: number; no: number; auto: string | null }[] = [
  { key: 'knife', titleEn: 'Someone gets a knife kill', titleUk: 'Когось заріжуть ножем', yes: 3.2, no: 1.3, auto: 'knife' },
  { key: 'zeus', titleEn: 'Someone gets a Zeus kill', titleUk: 'Буде кіл з Zeus', yes: 2.7, no: 1.42, auto: 'zeus' },
  { key: 'molotov', titleEn: 'Someone burns to death in a molotov', titleUk: 'Хтось згорить у молотові', yes: 1.65, no: 2.1, auto: 'fire' },
  { key: 'ace', titleEn: 'An ace in the match', titleUk: 'Буде ейс', yes: 3.4, no: 1.28, auto: 'ace' },
  { key: 'overtime', titleEn: 'A map goes to overtime', titleUk: 'Буде овертайм', yes: 4.0, no: 1.2, auto: 'overtime' },
  { key: 'bigfrag', titleEn: 'A player gets 25+ kills on a map', titleUk: 'Хтось зробить 25+ кілів за мапу', yes: 2.4, no: 1.52, auto: 'bigfrag' },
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
}

// Automatic results from imported statistics. Without data the market waits for an admin decision.
export async function autoSettleProps(tx: Tx, actor: Actor, matchId: string) {
  const props = await tx.select().from(schema.matchProps).where(and(eq(schema.matchProps.matchId, matchId), isNull(schema.matchProps.result)));
  const maps = (await tx.select().from(schema.matchMaps).where(eq(schema.matchMaps.matchId, matchId))).filter((m) => m.source !== 'FORFEIT');
  const stats = await tx.select().from(schema.playerMatchStats).where(eq(schema.playerMatchStats.matchId, matchId));
  for (const p of props) {
    let r: 'YES' | 'NO' | 'VOID' | null = null;
    if (p.auto === 'overtime') r = maps.length ? (maps.some((m) => m.scoreA + m.scoreB > 24) ? 'YES' : 'NO') : 'VOID';
    if (p.auto === 'bigfrag' && stats.length) r = stats.some((s) => s.kills >= 25) ? 'YES' : 'NO';
    if (p.auto === 'ace' && stats.length && stats.every((s) => s.multiKills)) r = stats.some((s) => (s.multiKills ?? [0])[0] > 0) ? 'YES' : 'NO';
    // Weapon events (knife / Zeus / fire): YES as soon as one happened; NO once every played map has its numbers.
    const ev = ({ knife: 'knifeKills', zeus: 'zeusKills', molotov: 'fireKills' } as const)[p.key as 'knife' | 'zeus' | 'molotov'];
    if (ev && maps.length) {
      if (maps.some((m) => (m[ev] ?? 0) > 0)) r = 'YES';
      else if (maps.every((m) => m[ev] != null)) r = 'NO';
    }
    if (!maps.length) r = 'VOID'; // forfeit: nothing was played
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
export async function setMapEvents(actor: Actor, mapId: string, ev: { knifeKills: number | null; zeusKills: number | null; fireKills: number | null }) {
  await db.transaction(async (tx) => {
    const [map] = await tx.select().from(schema.matchMaps).where(eq(schema.matchMaps.id, mapId)).for('update');
    if (!map) fail(404, 'not_found');
    await tx.update(schema.matchMaps).set(ev).where(eq(schema.matchMaps.id, mapId));
    await audit(tx, actor, 'match.map_events', 'match', map.matchId, { knifeKills: map.knifeKills, zeusKills: map.zeusKills, fireKills: map.fireKills }, ev);
    const [m] = await tx.select().from(schema.matches).where(eq(schema.matches.id, map.matchId));
    if (m.status === 'COMPLETED') await autoSettleProps(tx, actor, m.id);
  });
}

/** Safety net: weapon-event bets with no data 24 h after the match is confirmed are refunded, so nothing hangs. */
export async function voidStaleProps(actor: Actor, olderThanMs = 24 * 3600e3) {
  const cutoff = new Date(Date.now() - olderThanMs);
  return db.transaction(async (tx) => {
    const done = await tx.select({ id: schema.matches.id }).from(schema.matches).where(and(eq(schema.matches.status, 'COMPLETED'), lt(schema.matches.completedAt, cutoff)));
    if (!done.length) return 0;
    const stale = await tx.select().from(schema.matchProps).where(and(inArray(schema.matchProps.matchId, done.map((d) => d.id)), isNull(schema.matchProps.result), inArray(schema.matchProps.key, ['knife', 'zeus', 'molotov'])));
    for (const p of stale) { await autoSettleProps(tx, actor, p.matchId); }
    const still = await tx.select().from(schema.matchProps).where(and(inArray(schema.matchProps.id, stale.map((p) => p.id).concat('')), isNull(schema.matchProps.result)));
    for (const p of still) await settleProp(tx, actor, p, 'VOID');
    return still.length;
  });
}
