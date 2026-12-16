// Match predictions with AppexCoins: live odds from real tournament data, atomic staking, auditable settlement.
// Closed, non-cash internal game: virtual points only.
import crypto from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { db, schema, type Tx } from '@/db';
import { audit, type Actor } from './audit';
import { fail, pgCode } from './errors';
import { notify } from './notify';
import { liveView, type LiveView } from './live-core';
import { championProbabilities, mapWinFromScore, mapWinProbability, payoutFor, roundProbForMap, seriesWinFromState, seriesScoreDistribution, seriesWinProbability, teamStrength, toOdds, type TeamForm } from './odds';
import { getSettings, type SiteSettings } from './settings';
import { aggregatePlayers } from './stats/calc';
import { loadTournamentData, mapRowsFor, playedFromMatches, type MatchFull, type TournamentData } from './tournament/data';
import { swissStandings, roundRobinStandings } from './tournament/formats';
import { postLedger } from './wallet';

type Market = (typeof schema.predictionMarket.enumValues)[number];

export function buildTeamForms(data: TournamentData): Map<string, TeamForm> {
  const aggs = aggregatePlayers(mapRowsFor(data));
  const forms = new Map<string, TeamForm>();
  for (const t of data.teams) {
    const done = data.matches.filter((m) => m.result && (m.teamAId === t.id || m.teamBId === t.id))
      .sort((a, b) => (a.completedAt?.getTime() ?? 0) - (b.completedAt?.getTime() ?? 0));
    const mapRecord: TeamForm['mapRecord'] = {};
    const h2h: TeamForm['h2h'] = {};
    for (const m of done) {
      const isA = m.teamAId === t.id;
      const opp = (isA ? m.teamBId : m.teamAId)!;
      h2h[opp] = h2h[opp] || { played: 0, wins: 0 };
      h2h[opp].played++; if (m.result!.winnerId === t.id) h2h[opp].wins++;
      for (const mp of m.maps) {
        if (mp.source === 'FORFEIT') continue;
        mapRecord[mp.mapName] = mapRecord[mp.mapName] || { played: 0, wins: 0 };
        mapRecord[mp.mapName].played++;
        if ((isA ? mp.scoreA > mp.scoreB : mp.scoreB > mp.scoreA)) mapRecord[mp.mapName].wins++;
      }
    }
    const starters = t.members.filter((mm) => mm.active).map((mm) => mm.playerId);
    const ps = aggs.filter((a) => starters.includes(a.playerId) && a.rounds > 0);
    const totalR = ps.reduce((s, p) => s + p.rounds, 0);
    const lastMatch = done[done.length - 1];
    const lastLineup = lastMatch ? new Set(data.stats.filter((s) => s.matchId === lastMatch.id && s.playerId).map((s) => s.playerId)) : null;
    forms.set(t.id, {
      teamId: t.id, played: done.length, wins: done.filter((m) => m.result!.winnerId === t.id).length,
      recent: done.map((m) => m.result!.winnerId === t.id),
      avgRating: totalR ? ps.reduce((s, p) => s + p.rating * p.rounds, 0) / totalR : null,
      avgKd: ps.length ? ps.reduce((s, p) => s + p.kd, 0) / ps.length : null,
      avgAdr: ps.length ? ps.reduce((s, p) => s + p.adr, 0) / ps.length : null,
      mapRecord, h2h,
      rosterChanged: !!lastLineup && lastLineup.size > 0 && starters.some((id) => !lastLineup.has(id)),
      avgHours: (() => { const hs = starters.map((id) => data.steamMinutes.get(id)).filter((x): x is number => x != null).map((m) => m / 60); return hs.length ? hs.reduce((a, b) => a + b, 0) / hs.length : null; })(),
    });
  }
  return forms;
}

export function matchOpenForPredictions(m: Pick<MatchFull, 'status' | 'predictionsOpen' | 'scheduledAt' | 'teamAId' | 'teamBId' | 'result'>, s: SiteSettings, now = new Date()) {
  if (!s.features.predictions || s.predictionsPaused) return false;
  if (!m.teamAId || !m.teamBId || m.result) return false;
  if (m.status !== 'UPCOMING' && m.status !== 'POSTPONED') return false;
  if (!m.predictionsOpen) return false;
  if (m.scheduledAt && m.scheduledAt <= now) return false; // predictions lock at match start
  return true;
}

export type MatchMarkets = {
  open: boolean;
  live: LiveView | null;     // set while the match is in play
  winnerOpen: boolean;
  mapOpen: Record<number, boolean>;
  probA: number;
  winner: { selection: string; prob: number; odds: number }[];
  exactScore: { selection: string; prob: number; odds: number }[];
  maps: { mapOrder: number; mapName: string | null; options: { selection: string; prob: number; odds: number }[] }[];
  props: { id: string; titleEn: string; titleUk: string; result: string | null; options: { selection: 'YES' | 'NO'; odds: number }[] }[];
};

export function marketsFor(data: TournamentData, forms: Map<string, TeamForm>, match: MatchFull, s: SiteSettings): MatchMarkets | null {
  if (!match.teamAId || !match.teamBId) return null;
  const A = forms.get(match.teamAId), B = forms.get(match.teamBId);
  if (!A || !B) return null;
  const w = s.oddsWeights, margin = s.oddsMargin;
  const p = mapWinProbability(A, B, w);
  const pSeries = match.bo > 1 ? seriesWinProbability(p, match.bo) : p;
  const open = matchOpenForPredictions(match, s);
  const res: MatchMarkets = {
    open, live: null, winnerOpen: open, mapOpen: {}, probA: pSeries,
    winner: [
      { selection: match.teamAId, prob: pSeries, odds: toOdds(pSeries, margin) },
      { selection: match.teamBId, prob: 1 - pSeries, odds: toOdds(1 - pSeries, margin) },
    ],
    exactScore: match.bo > 1 ? seriesScoreDistribution(p, match.bo).map((x) => ({ selection: `${x.a}-${x.b}`, prob: x.p, odds: toOdds(x.p, margin) })) : [],
    maps: [],
    props: match.props.map((p) => ({ id: p.id, titleEn: p.titleEn, titleUk: p.titleUk, result: p.result, options: [{ selection: 'YES' as const, odds: Number(p.oddsYes) }, { selection: 'NO' as const, odds: Number(p.oddsNo) }] })),
  };
  for (let i = 1; i <= match.bo; i++) {
    const planned = match.maps.find((m) => m.order === i)?.mapName ?? null;
    const pm = mapWinProbability(A, B, w, planned ?? undefined);
    res.maps.push({ mapOrder: i, mapName: planned, options: [
      { selection: match.teamAId, prob: pm, odds: toOdds(pm, margin) },
      { selection: match.teamBId, prob: 1 - pm, odds: toOdds(1 - pm, margin) },
    ] });
    res.mapOpen[i] = open;
  }
  if (match.status === 'LIVE') applyLive(res, match, A, B, s);
  return res;
}

// In play: odds follow the live score. Only the match winner and map winners are offered; exact score and fun props stay closed.
function applyLive(res: MatchMarkets, match: MatchFull, A: TeamForm, B: TeamForm, s: SiteSettings) {
  const v = liveView(match, s);
  res.live = v;
  res.open = false;
  res.winnerOpen = false;
  for (const k of Object.keys(res.mapOpen)) res.mapOpen[+k] = false;
  if (!v.active) return;
  const w = s.oddsWeights, margin = s.oddsMargin;
  const pPre = mapWinProbability(A, B, w, v.mapName ?? undefined);
  const pCur = mapWinFromScore(v.a, v.b, roundProbForMap(pPre));
  const pNext = mapWinProbability(A, B, w);
  const pSeries = match.bo > 1 ? seriesWinFromState(v.mapsA, v.mapsB, match.bo, pCur, pNext) : pCur;
  res.probA = pSeries;
  res.winner = [
    { selection: match.teamAId!, prob: pSeries, odds: toOdds(pSeries, margin) },
    { selection: match.teamBId!, prob: 1 - pSeries, odds: toOdds(1 - pSeries, margin) },
  ];
  res.winnerOpen = v.matchOpen && v.reason === 'ok';
  const gateOk = v.reason === 'ok';
  for (const mp of res.maps) {
    const idx = mp.mapOrder - 1;
    if (idx === v.mapIndex) {
      mp.options = [
        { selection: match.teamAId!, prob: pCur, odds: toOdds(pCur, margin) },
        { selection: match.teamBId!, prob: 1 - pCur, odds: toOdds(1 - pCur, margin) },
      ];
      res.mapOpen[mp.mapOrder] = gateOk && v.mapOpen;
    } else res.mapOpen[mp.mapOrder] = idx > v.mapIndex && gateOk; // later maps: pre-match odds, open while the match is undecided
  }
}

export function championMarket(data: TournamentData, forms: Map<string, TeamForm>, s: SiteSettings) {
  const playoffStarted = data.matches.some((m) => m.stage?.type === 'PLAYOFF' && m.status !== 'UPCOMING' && m.status !== 'POSTPONED');
  // Teams eliminated in the group stage, knocked out, or not in the bracket (once it exists) cannot win.
  const eliminated = new Set<string>([
    ...(groupStandingsOf(data)?.rows.filter((r) => r.status === 'eliminated').map((r) => r.teamId) ?? []),
    ...data.matches.filter((m) => m.stage?.type === 'PLAYOFF' && m.result).map((m) => (m.result!.winnerId === m.teamAId ? m.teamBId : m.teamAId)).filter(Boolean) as string[],
  ]);
  const playoffTeams = new Set(data.matches.filter((m) => m.stage?.type === 'PLAYOFF').flatMap((m) => [m.teamAId, m.teamBId]).filter(Boolean) as string[]);
  const candidates = data.teams.filter((t) => t.status === 'APPROVED' && !eliminated.has(t.id) && (!playoffTeams.size || playoffTeams.has(t.id)));
  const probs = championProbabilities(candidates.map((t) => ({ teamId: t.id, strength: teamStrength(forms.get(t.id)!) })));
  const open = s.features.predictions && !s.predictionsPaused && !playoffStarted && data.tournament.status !== 'COMPLETED' && candidates.length > 1;
  return { open, options: probs.map((x) => ({ selection: x.teamId, prob: x.p, odds: toOdds(x.p, s.oddsMargin) })).sort((a, b) => b.prob - a.prob) };
}

export type PlaceInput = { matchId?: string | null; market: Market; mapOrder?: number; propId?: string | null; selection: string; stake: number; expectedOdds?: number };

/** Current odds for one selection (shared by single predictions and express legs). */
export function quoteSelection(data: TournamentData, forms: Map<string, TeamForm>, s: SiteSettings, input: Omit<PlaceInput, 'stake'>): { odds: number; mapOrder: number; live: boolean } {
  let mapOrder = 0;
  if (input.market === 'CHAMPION') {
    const cm = championMarket(data, forms, s);
    if (!cm.open) fail(400, 'market_closed');
    const opt = cm.options.find((o) => o.selection === input.selection);
    if (!opt) fail(400, 'invalid_selection');
    return { odds: opt!.odds, mapOrder, live: false };
  }
  const match = data.matches.find((m) => m.id === input.matchId);
  if (!match) fail(404, 'match_not_found');
  const mk = marketsFor(data, forms, match!, s);
  if (!mk) fail(400, 'market_closed');
  if (mk!.live) {
    // In play: match winner and map winners only, each with its own open flag.
    let o;
    if (input.market === 'MATCH_WINNER' && mk!.winnerOpen) o = mk!.winner.find((x) => x.selection === input.selection);
    else if (input.market === 'MAP_WINNER' && mk!.mapOpen[input.mapOrder || 0]) o = mk!.maps.find((m) => m.mapOrder === input.mapOrder)?.options.find((x) => x.selection === input.selection);
    else fail(400, mk!.live.reason === 'stale' ? 'live_stale' : 'market_closed');
    if (!o) fail(400, 'invalid_selection');
    return { odds: o!.odds, mapOrder: input.market === 'MAP_WINNER' ? input.mapOrder || 0 : 0, live: true };
  }
  if (!mk!.open) fail(400, 'market_closed');
  let opt;
  if (input.market === 'PROP') {
    const prop = mk!.props.find((p) => p.id === input.propId);
    if (!prop || prop.result) fail(400, 'market_closed');
    opt = prop!.options.find((o) => o.selection === input.selection);
  } else if (input.market === 'MATCH_WINNER') opt = mk!.winner.find((o) => o.selection === input.selection);
  else if (input.market === 'EXACT_SCORE') opt = mk!.exactScore.find((o) => o.selection === input.selection);
  else { mapOrder = input.mapOrder || 0; opt = mk!.maps.find((m) => m.mapOrder === mapOrder)?.options.find((o) => o.selection === input.selection); }
  if (!opt) fail(400, 'invalid_selection');
  return { odds: opt!.odds, mapOrder, live: false };
}

export async function placePrediction(userId: string, tournamentId: string, input: PlaceInput) {
  const s = await getSettings();
  if (!s.features.predictions) fail(400, 'predictions_disabled');
  if (s.predictionsPaused) fail(400, 'predictions_paused');
  if (!Number.isInteger(input.stake) || input.stake < s.minStake || input.stake > s.maxStake) fail(400, 'stake_limits', { min: s.minStake, max: s.maxStake });
  const data = await loadTournamentData(tournamentId);
  const forms = buildTeamForms(data);
  const { odds, mapOrder, live } = quoteSelection(data, forms, s, input);
  if (input.expectedOdds != null && Math.abs(input.expectedOdds - odds!) > 0.001) fail(409, 'odds_changed', { odds: odds!.toFixed(2) });
  const payout = payoutFor(input.stake, odds!);
  try {
    return await db.transaction(async (tx) => {
      if (input.matchId) {
        // Lock the match so a concurrent "start match" cannot slip between the check and the stake.
        const r = await tx.execute(sql`select status, predictions_open, scheduled_at, live from matches where id = ${input.matchId} for update`);
        const m = r.rows[0] as { status: string; predictions_open: boolean; scheduled_at: Date | null; live: { updatedAt?: string } | null } | undefined;
        if (live) { if (!m || m.status !== 'LIVE') fail(400, 'market_closed'); }
        else if (!m || !['UPCOMING', 'POSTPONED'].includes(m.status) || !m.predictions_open || (m.scheduled_at && new Date(m.scheduled_at) <= new Date())) fail(400, 'market_closed');
      }
      const [pred] = await tx.insert(schema.predictions).values({
        userId, tournamentId, matchId: input.matchId || null, market: input.market, mapOrder, selection: input.selection, propId: input.market === 'PROP' ? input.propId ?? null : null,
        odds: odds!.toFixed(2), stake: input.stake, potentialPayout: payout, live,
      }).returning();
      const { tx: ledger } = await postLedger(tx, {
        userId, amount: -input.stake, category: 'PREDICTION_STAKE', reason: `Prediction stake (${input.market})`,
        idempotencyKey: `stake:${pred.id}`, refType: 'prediction', refId: pred.id,
      });
      await tx.update(schema.predictions).set({ stakeTransactionId: ledger.id }).where(eq(schema.predictions.id, pred.id));
      return { ...pred, stakeTransactionId: ledger.id };
    });
  } catch (e) {
    if (pgCode(e) === '23505') fail(409, 'duplicate_prediction');
    throw e;
  }
}

export async function settlePrediction(tx: Tx, actor: Actor, pred: typeof schema.predictions.$inferSelect, outcome: 'WON' | 'LOST' | 'REFUNDED', note: string) {
  const upd = await tx.update(schema.predictions).set({ status: outcome })
    .where(and(eq(schema.predictions.id, pred.id), eq(schema.predictions.status, 'OPEN'))).returning({ id: schema.predictions.id });
  if (!upd.length) return null; // already settled: settlement is idempotent
  let payout = 0, txId: string | null = null;
  if (outcome === 'WON') {
    payout = pred.potentialPayout;
    txId = (await postLedger(tx, { userId: pred.userId, amount: payout, category: 'PREDICTION_PAYOUT', reason: 'Prediction won', idempotencyKey: `payout:${pred.id}`, refType: 'prediction', refId: pred.id, actorId: actor.id })).tx.id;
  } else if (outcome === 'REFUNDED') {
    payout = pred.stake;
    txId = (await postLedger(tx, { userId: pred.userId, amount: payout, category: 'PREDICTION_REFUND', reason: `Prediction refunded: ${note}`, idempotencyKey: `refund:${pred.id}`, refType: 'prediction', refId: pred.id, actorId: actor.id })).tx.id;
  }
  await tx.insert(schema.predictionSettlements).values({ predictionId: pred.id, outcome, payout, transactionId: txId, settledById: actor.id, note });
  const title = outcome === 'WON' ? `Прогноз зіграв: +${payout} APC` : outcome === 'REFUNDED' ? `Прогноз повернено: +${payout} APC` : 'Прогноз не зіграв';
  await notify(tx, pred.userId, 'prediction', title, note, '/coins');
  return outcome;
}

// Settle all open predictions of a confirmed match.
export async function settleMatchPredictions(tx: Tx, actor: Actor, match: { id: string; teamAId: string | null; teamBId: string | null; winnerId: string | null; mapsA: number; mapsB: number }, maps: { order: number; scoreA: number; scoreB: number; source: string }[]) {
  const open = (await tx.select().from(schema.predictions).where(and(eq(schema.predictions.matchId, match.id), eq(schema.predictions.status, 'OPEN'))))
    .filter((p) => p.market !== 'PROP'); // fun markets settle separately (props.ts)
  let settled = 0;
  for (const p of open) {
    let outcome: 'WON' | 'LOST' | 'REFUNDED';
    if (p.market === 'MATCH_WINNER') outcome = p.selection === match.winnerId ? 'WON' : 'LOST';
    else if (p.market === 'EXACT_SCORE') outcome = p.selection === `${match.mapsA}-${match.mapsB}` ? 'WON' : 'LOST';
    else {
      const mp = maps.find((m) => m.order === p.mapOrder);
      if (!mp || mp.source === 'FORFEIT') outcome = 'REFUNDED';
      else outcome = p.selection === (mp.scoreA > mp.scoreB ? match.teamAId : match.teamBId) ? 'WON' : 'LOST';
    }
    if (await settlePrediction(tx, actor, p, outcome, outcome === 'REFUNDED' ? 'Map was not played' : `Match result ${match.mapsA}-${match.mapsB}`)) settled++;
  }
  return settled;
}

export async function refundMatchPredictions(tx: Tx, actor: Actor, matchId: string, reason: string) {
  const open = await tx.select().from(schema.predictions).where(and(eq(schema.predictions.matchId, matchId), eq(schema.predictions.status, 'OPEN')));
  for (const p of open) await settlePrediction(tx, actor, p, 'REFUNDED', reason);
  return open.length;
}

export async function settleChampionPredictions(tx: Tx, actor: Actor, tournamentId: string, championId: string) {
  const open = await tx.select().from(schema.predictions)
    .where(and(eq(schema.predictions.tournamentId, tournamentId), eq(schema.predictions.market, 'CHAMPION'), eq(schema.predictions.status, 'OPEN')));
  for (const p of open) await settlePrediction(tx, actor, p, p.selection === championId ? 'WON' : 'LOST', 'Tournament champion decided');
}

export async function adjustBalance(actor: Actor, userId: string, amount: number, reason: string, category: 'ADMIN_ADJUSTMENT' | 'CHALLENGE_REWARD' = 'ADMIN_ADJUSTMENT') {
  if (!reason?.trim()) fail(400, 'reason_required');
  if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 1_000_000) fail(400, 'invalid_amount');
  return db.transaction(async (tx) => {
    const [w] = await tx.select().from(schema.wallets).where(eq(schema.wallets.userId, userId));
    if (!w) fail(404, 'wallet_not_found');
    const { tx: row } = await postLedger(tx, { userId, amount, category, reason, idempotencyKey: `adj:${crypto.randomUUID()}`, refType: 'admin', actorId: actor.id });
    await audit(tx, actor, 'economy.adjust', 'wallet', w.id, { balance: w.balance }, { balance: row.balanceAfter, amount }, reason);
    await notify(tx, userId, 'coins', `${amount > 0 ? '+' : ''}${amount} AppexCoins`, reason, '/coins');
    return row;
  });
}

// Group-stage standings without importing the engine (avoids a module cycle).
function groupStandingsOf(data: TournamentData) {
  const stage = data.stages.find((x) => x.type === 'SWISS' || x.type === 'ROUND_ROBIN');
  if (!stage) return null;
  const ms = data.matches.filter((m) => m.stageId === stage.id && m.status !== 'CANCELLED');
  const teams = data.teams.filter((t) => t.status === 'APPROVED').map((t, i) => ({ id: t.id, seed: t.seed ?? 1000 + i }));
  const st = data.tournament.settings;
  if (stage.type === 'SWISS') return { rows: swissStandings(teams, playedFromMatches(ms), { rounds: st.swissRounds, winsToQualify: st.swissWinsToQualify, lossesToEliminate: st.swissLossesToEliminate, qualificationSlots: st.qualificationSlots }, 0) };
  return { rows: roundRobinStandings(teams, playedFromMatches(ms)).map((r) => ({ ...r, status: 'active' as const })) };
}
