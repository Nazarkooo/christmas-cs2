// Express (accumulator) bets: one stake on 2–6 selections from DIFFERENT matches.
// Odds multiply; the bet wins only if every leg wins. A refunded leg (map not played, market void) counts as 1.00;
// if every leg is void the stake is returned.
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db, schema, type Tx } from '@/db';
import type { Actor } from './audit';
import { fail } from './errors';
import { notify } from './notify';
import { payoutFor } from './odds';
import { buildTeamForms, quoteSelection } from './predictions';
import { getSettings } from './settings';
import { loadTournamentData } from './tournament/data';
import { postLedger } from './wallet';

export const EXPRESS_MIN_LEGS = 2;
export const EXPRESS_MAX_LEGS = 6;
export const EXPRESS_MAX_ODDS = 100;

export type ExpressLegInput = {
  matchId: string; market: 'MATCH_WINNER' | 'EXACT_SCORE' | 'MAP_WINNER' | 'PROP';
  mapOrder?: number; propId?: string | null; selection: string; expectedOdds?: number; title: string; pick: string;
};

export async function placeExpress(userId: string, tournamentId: string, input: { legs: ExpressLegInput[]; stake: number }) {
  const s = await getSettings();
  if (!s.features.predictions) fail(400, 'predictions_disabled');
  if (s.predictionsPaused) fail(400, 'predictions_paused');
  if (!Number.isInteger(input.stake) || input.stake < s.minStake || input.stake > s.maxStake) fail(400, 'stake_limits', { min: s.minStake, max: s.maxStake });
  if (input.legs.length < EXPRESS_MIN_LEGS || input.legs.length > EXPRESS_MAX_LEGS) fail(400, 'express_legs', { min: EXPRESS_MIN_LEGS, max: EXPRESS_MAX_LEGS });
  if (new Set(input.legs.map((l) => l.matchId)).size !== input.legs.length) fail(400, 'express_same_match');

  const data = await loadTournamentData(tournamentId);
  const forms = buildTeamForms(data);
  const quoted = input.legs.map((l) => {
    const q = quoteSelection(data, forms, s, l);
    if (l.expectedOdds != null && Math.abs(l.expectedOdds - q.odds) > 0.001) fail(409, 'odds_changed', { odds: q.odds.toFixed(2) });
    return { ...l, odds: q.odds, mapOrder: q.mapOrder };
  });
  const total = Math.min(EXPRESS_MAX_ODDS, Math.round(quoted.reduce((a, l) => a * l.odds, 1) * 100) / 100);
  const potential = payoutFor(input.stake, total);

  return db.transaction(async (tx) => {
    // Lock every match so none of them can start between the check and the stake.
    for (const l of quoted) {
      const r = await tx.execute(sql`select status, predictions_open, scheduled_at from matches where id = ${l.matchId} for update`);
      const m = r.rows[0] as { status: string; predictions_open: boolean; scheduled_at: Date | null } | undefined;
      if (!m || !['UPCOMING', 'POSTPONED'].includes(m.status) || !m.predictions_open || (m.scheduled_at && new Date(m.scheduled_at) <= new Date())) fail(400, 'market_closed');
    }
    const [bet] = await tx.insert(schema.expressBets).values({ userId, tournamentId, stake: input.stake, odds: total.toFixed(2), potentialPayout: potential }).returning();
    await tx.insert(schema.expressLegs).values(quoted.map((l) => ({
      expressId: bet.id, matchId: l.matchId, market: l.market, mapOrder: l.mapOrder, propId: l.market === 'PROP' ? l.propId ?? null : null,
      selection: l.selection, odds: l.odds.toFixed(2), title: l.title.slice(0, 160), pick: l.pick.slice(0, 80),
    })));
    const { tx: ledger } = await postLedger(tx, { userId, amount: -input.stake, category: 'PREDICTION_STAKE', reason: `Express stake (${quoted.length} legs)`, idempotencyKey: `xstake:${bet.id}`, refType: 'express', refId: bet.id });
    await tx.update(schema.expressBets).set({ stakeTransactionId: ledger.id }).where(eq(schema.expressBets.id, bet.id));
    return { ...bet, legs: quoted.length };
  });
}

type LegOutcome = 'WON' | 'LOST' | 'VOID';

async function setLeg(tx: Tx, actor: Actor, leg: typeof schema.expressLegs.$inferSelect, outcome: LegOutcome) {
  const upd = await tx.update(schema.expressLegs).set({ status: outcome }).where(and(eq(schema.expressLegs.id, leg.id), eq(schema.expressLegs.status, 'OPEN'))).returning({ id: schema.expressLegs.id });
  if (upd.length) await evaluate(tx, actor, leg.expressId);
}

/** Re-checks an express after one of its legs changed and pays it out when it is decided. Idempotent. */
async function evaluate(tx: Tx, actor: Actor, expressId: string) {
  const [bet] = await tx.select().from(schema.expressBets).where(eq(schema.expressBets.id, expressId)).for('update');
  if (!bet || bet.status !== 'OPEN') return;
  const legs = await tx.select().from(schema.expressLegs).where(eq(schema.expressLegs.expressId, expressId));
  const close = (status: 'WON' | 'LOST' | 'REFUNDED', payout: number) => tx.update(schema.expressBets).set({ status, payout, settledAt: new Date() }).where(eq(schema.expressBets.id, expressId));
  if (legs.some((l) => l.status === 'LOST')) {
    await close('LOST', 0);
    await notify(tx, bet.userId, 'prediction', 'Експрес не зіграв', `Подій: ${legs.length}`, '/coins');
    return;
  }
  if (legs.some((l) => l.status === 'OPEN')) return;
  const winning = legs.filter((l) => l.status === 'WON');
  if (!winning.length) {
    await close('REFUNDED', bet.stake);
    await postLedger(tx, { userId: bet.userId, amount: bet.stake, category: 'PREDICTION_REFUND', reason: 'Express refunded: every leg was void', idempotencyKey: `xrefund:${bet.id}`, refType: 'express', refId: bet.id, actorId: actor.id });
    await notify(tx, bet.userId, 'prediction', `Експрес повернено: +${bet.stake} APC`, '', '/coins');
    return;
  }
  const odds = Math.min(EXPRESS_MAX_ODDS, Math.round(winning.reduce((a, l) => a * Number(l.odds), 1) * 100) / 100);
  const payout = payoutFor(bet.stake, odds);
  await close('WON', payout);
  await postLedger(tx, { userId: bet.userId, amount: payout, category: 'PREDICTION_PAYOUT', reason: `Express won @ ${odds.toFixed(2)}`, idempotencyKey: `xpayout:${bet.id}`, refType: 'express', refId: bet.id, actorId: actor.id });
  await notify(tx, bet.userId, 'prediction', `Експрес зіграв: +${payout} APC`, `Коефіцієнт ${odds.toFixed(2)}`, '/coins');
}

/** Match confirmed: settle winner / exact score / map legs of that match. */
export async function settleExpressLegsForMatch(tx: Tx, actor: Actor, match: { id: string; teamAId: string | null; teamBId: string | null; winnerId: string | null; mapsA: number; mapsB: number }, maps: { order: number; scoreA: number; scoreB: number; source: string }[]) {
  const legs = await tx.select().from(schema.expressLegs).where(and(eq(schema.expressLegs.matchId, match.id), eq(schema.expressLegs.status, 'OPEN')));
  for (const l of legs) {
    if (l.market === 'PROP') continue; // settled with the prop
    let o: LegOutcome;
    if (l.market === 'MATCH_WINNER') o = l.selection === match.winnerId ? 'WON' : 'LOST';
    else if (l.market === 'EXACT_SCORE') o = l.selection === `${match.mapsA}-${match.mapsB}` ? 'WON' : 'LOST';
    else {
      const mp = maps.find((m) => m.order === l.mapOrder);
      o = !mp || mp.source === 'FORFEIT' ? 'VOID' : l.selection === (mp.scoreA > mp.scoreB ? match.teamAId : match.teamBId) ? 'WON' : 'LOST';
    }
    await setLeg(tx, actor, l, o);
  }
}

/** A fun market got its result. */
export async function settleExpressLegsForProp(tx: Tx, actor: Actor, propId: string, result: 'YES' | 'NO' | 'VOID') {
  const legs = await tx.select().from(schema.expressLegs).where(and(eq(schema.expressLegs.propId, propId), eq(schema.expressLegs.status, 'OPEN')));
  for (const l of legs) await setLeg(tx, actor, l, result === 'VOID' ? 'VOID' : l.selection === result ? 'WON' : 'LOST');
}

/** Match cancelled or its line-up changed: its legs become void (the rest of the express stays alive). */
export async function voidExpressLegsForMatch(tx: Tx, actor: Actor, matchId: string) {
  const legs = await tx.select().from(schema.expressLegs).where(and(eq(schema.expressLegs.matchId, matchId), eq(schema.expressLegs.status, 'OPEN')));
  for (const l of legs) await setLeg(tx, actor, l, 'VOID');
  return legs.length;
}

export async function myExpressBets(userId: string, limit = 30) {
  const bets = await db.select().from(schema.expressBets).where(eq(schema.expressBets.userId, userId)).orderBy(desc(schema.expressBets.createdAt)).limit(limit);
  const legs = bets.length ? await db.select().from(schema.expressLegs).where(inArray(schema.expressLegs.expressId, bets.map((b) => b.id))) : [];
  return bets.map((b) => ({ ...b, legs: legs.filter((l) => l.expressId === b.id) }));
}
