// Tournament engine (database side): stages, Swiss rounds, round robin, playoffs, match lifecycle and progression.
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db, schema, type Tx } from '@/db';
import { audit, SYSTEM, type Actor } from '../audit';
import { fail } from '../errors';
import { activity, notify } from '../notify';
import { buildTeamForms, marketsFor, refundMatchPredictions, settleChampionPredictions, settleMatchPredictions } from '../predictions';
import { getSettings } from '../settings';
import { refreshDerived } from '../stats/derived';
import { addDefaultProps, autoSettleProps } from '../props';
import { settleExpressLegsForMatch, voidExpressLegsForMatch } from '../express';
import { DEFAULT_SETTINGS, requireCurrentTournament } from './current';
import { loadTournamentData, playedFromMatches, seriesSummary, teamName, type TournamentData } from './data';
import {
  buildBracket, mapsToWin, roundRobinFixtures, roundRobinStandings, swissFinished, swissMatchBo, swissPairings, swissStandings,
  type Pairing, type StandingRow, type SwissConfig,
} from './formats';

type Format = (typeof schema.tournamentFormat.enumValues)[number];
type Settings = typeof schema.tournaments.$inferSelect['settings'];

export const swissCfg = (s: Settings): SwissConfig => ({
  rounds: s.swissRounds, winsToQualify: s.swissWinsToQualify, lossesToEliminate: s.swissLossesToEliminate, qualificationSlots: s.qualificationSlots,
});

const approvedTeams = (data: TournamentData) => data.teams.filter((t) => t.status === 'APPROVED')
  .map((t, i) => ({ id: t.id, seed: t.seed ?? 1000 + i }));

export function groupStage(data: TournamentData) {
  return data.stages.find((s) => s.type === 'SWISS' || s.type === 'ROUND_ROBIN') || null;
}

// Standings of the group stage (Swiss or round robin).
export function groupStandings(data: TournamentData): { type: 'SWISS' | 'ROUND_ROBIN'; rows: StandingRow[]; groups?: { label: string; rows: StandingRow[] }[]; roundsPlayed: number; finished: boolean } | null {
  const stage = groupStage(data);
  if (!stage) return null;
  const matches = data.matches.filter((m) => m.stageId === stage.id && m.status !== 'CANCELLED');
  const played = playedFromMatches(matches);
  const teams = approvedTeams(data);
  if (stage.type === 'SWISS') {
    const complete = (r: number) => matches.filter((m) => m.round === r).every((m) => m.result);
    const rounds = Math.max(0, ...matches.map((m) => m.round));
    const roundsPlayed = rounds && complete(rounds) ? rounds : Math.max(0, rounds - 1);
    const rows = swissStandings(teams, played, swissCfg(data.tournament.settings), roundsPlayed);
    return { type: 'SWISS', rows, roundsPlayed, finished: swissFinished(rows) && matches.every((m) => m.result) };
  }
  const roundsPlayed = Math.max(0, ...matches.filter((m) => m.result).map((m) => m.round));
  const finished = matches.length > 0 && matches.every((m) => m.result);
  const labels = [...new Set(data.teams.filter((t) => t.status === 'APPROVED' && t.groupLabel).map((t) => t.groupLabel!))].sort();
  if (labels.length > 1) {
    const groups = labels.map((label) => {
      const ids = new Set(data.teams.filter((t) => t.groupLabel === label).map((t) => t.id));
      return { label, rows: roundRobinStandings(teams.filter((t) => ids.has(t.id)), played.filter((m) => ids.has(m.teamA) && ids.has(m.teamB))) };
    });
    return { type: 'ROUND_ROBIN', rows: groups.flatMap((g) => g.rows), groups, roundsPlayed, finished };
  }
  return { type: 'ROUND_ROBIN', rows: roundRobinStandings(teams, played), roundsPlayed, finished };
}

// Group draw for the groups format: up to 4 teams play one group, more teams are split into two random groups.
export async function drawGroups(actor: Actor) {
  const t = await requireCurrentTournament();
  if (t.status === 'ONGOING' || t.status === 'COMPLETED') fail(400, 'already_started');
  if (t.format !== 'GROUPS_PLAYOFFS') fail(400, 'format_not_groups');
  const teams = await db.select().from(schema.teams).where(and(eq(schema.teams.tournamentId, t.id), eq(schema.teams.status, 'APPROVED')));
  if (teams.length < 2) fail(400, 'not_enough_teams');
  const groupCount = teams.length > 4 ? 2 : 1;
  const shuffled = [...teams].sort(() => Math.random() - 0.5);
  const result: { teamId: string; name: string; group: string }[] = [];
  await db.transaction(async (tx) => {
    await tx.update(schema.teams).set({ groupLabel: null }).where(eq(schema.teams.tournamentId, t.id));
    for (const [i, team] of shuffled.entries()) {
      const group = 'AB'[i % groupCount];
      await tx.update(schema.teams).set({ groupLabel: group, seed: i + 1 }).where(eq(schema.teams.id, team.id));
      result.push({ teamId: team.id, name: team.name, group });
    }
    if (groupCount > 1) {
      const line = (g: string) => result.filter((r) => r.group === g).map((r) => r.name).join(', ');
      await activity(tx, 'draw', `Group draw: A — ${line('A')}; B — ${line('B')}`, `Жеребкування: група A — ${line('A')}; група B — ${line('B')}`, '/tournament', t.id);
    }
    await audit(tx, actor, 'groups.draw', 'tournament', t.id, teams.map((x) => ({ id: x.id, group: x.groupLabel })), result);
  });
  return result;
}

// ---------- Setup ----------
export type TournamentInput = {
  name: string; edition: number; format: Format; settings: Settings;
  registrationDeadline: Date | null; startAt: Date | null; playoffsAt: Date | null; finalAt: Date | null;
};

export async function createTournament(actor: Actor, input: TournamentInput) {
  return db.transaction(async (tx) => {
    await tx.update(schema.tournaments).set({ isCurrent: false });
    const slug = `${input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${input.edition}`;
    const [t] = await tx.insert(schema.tournaments).values({ ...input, slug, status: 'REGISTRATION', isCurrent: true }).returning();
    await audit(tx, actor, 'tournament.create', 'tournament', t.id, null, t);
    return t;
  });
}

export async function updateTournament(actor: Actor, id: string, patch: Partial<TournamentInput> & { status?: 'DRAFT' | 'REGISTRATION' }) {
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(schema.tournaments).where(eq(schema.tournaments.id, id)).for('update');
    if (!before) fail(404, 'not_found');
    const started = before.status === 'ONGOING' || before.status === 'COMPLETED';
    if (started && (patch.format && patch.format !== before.format)) fail(400, 'format_locked');
    if (started && patch.status) fail(400, 'already_started');
    const next = { ...patch, settings: patch.settings ? { ...before.settings, ...patch.settings } : before.settings };
    const [after] = await tx.update(schema.tournaments).set(next).where(eq(schema.tournaments.id, id)).returning();
    await audit(tx, actor, 'tournament.update', 'tournament', id, before, after);
    return after;
  });
}

export async function setSeeds(actor: Actor, teamIds: string[]) {
  const t = await requireCurrentTournament();
  if (t.status !== 'REGISTRATION' && t.status !== 'DRAFT') fail(400, 'already_started');
  await db.transaction(async (tx) => {
    const before = await tx.select({ id: schema.teams.id, seed: schema.teams.seed }).from(schema.teams).where(eq(schema.teams.tournamentId, t.id));
    for (let i = 0; i < teamIds.length; i++) {
      await tx.update(schema.teams).set({ seed: i + 1 }).where(and(eq(schema.teams.id, teamIds[i]), eq(schema.teams.tournamentId, t.id)));
    }
    await audit(tx, actor, 'tournament.seeds', 'tournament', t.id, before, teamIds);
  });
}

async function insertMatch(tx: Tx, v: typeof schema.matches.$inferInsert) {
  const [m] = await tx.insert(schema.matches).values(v).returning();
  await addDefaultProps(tx, m.id);
  return m;
}

export async function startTournament(actor: Actor) {
  const t = await requireCurrentTournament();
  if (t.status === 'ONGOING' || t.status === 'COMPLETED') fail(400, 'already_started');
  const s = await getSettings();
  const data = await loadTournamentData(t.id);
  const teams = data.teams.filter((x) => x.status === 'APPROVED');
  if (teams.length < 2) fail(400, 'not_enough_teams');
  for (const team of teams) {
    const starters = team.members.filter((m) => m.active && m.role === 'STARTER');
    if (starters.length !== s.teamSize) fail(400, 'team_roster_incomplete', { team: team.name });
  }
  if ((t.format === 'SWISS_PLAYOFFS') && teams.length % 2) fail(400, 'odd_team_count');
  return db.transaction(async (tx) => {
    // Default seeds by approval order where an admin did not seed.
    let next = Math.max(0, ...teams.map((x) => x.seed ?? 0)) + 1;
    for (const team of teams.filter((x) => x.seed == null)) await tx.update(schema.teams).set({ seed: next++ }).where(eq(schema.teams.id, team.id));
    const plan: Record<Format, ('SWISS' | 'ROUND_ROBIN' | 'PLAYOFF')[]> = {
      SWISS_PLAYOFFS: ['SWISS', 'PLAYOFF'], ROUND_ROBIN_PLAYOFFS: ['ROUND_ROBIN', 'PLAYOFF'], ROUND_ROBIN: ['ROUND_ROBIN'], PLAYOFFS: ['PLAYOFF'], GROUPS_PLAYOFFS: ['ROUND_ROBIN', 'PLAYOFF'],
    };
    const names = { SWISS: 'Swiss Stage', ROUND_ROBIN: 'Group Stage', PLAYOFF: 'Playoffs' };
    const stages = [];
    for (const [i, type] of plan[t.format].entries()) {
      const [st] = await tx.insert(schema.tournamentStages).values({ tournamentId: t.id, type, order: i + 1, name: names[type], status: i === 0 ? 'ACTIVE' : 'PENDING' }).returning();
      stages.push(st);
    }
    await tx.update(schema.tournaments).set({ status: 'ONGOING' }).where(eq(schema.tournaments.id, t.id));
    const first = stages[0];
    if (first.type === 'ROUND_ROBIN') {
      const sorted = teams.sort((a, b) => (a.seed ?? 0) - (b.seed ?? 0));
      if (t.format === 'GROUPS_PLAYOFFS') {
        if (sorted.length <= 4) { for (const x of sorted) { x.groupLabel = 'A'; await tx.update(schema.teams).set({ groupLabel: 'A' }).where(eq(schema.teams.id, x.id)); } }
        else if (sorted.some((x) => !x.groupLabel)) fail(400, 'groups_not_drawn');
      }
      const labels = [...new Set(sorted.map((x) => x.groupLabel ?? ''))].sort();
      let slot = 0;
      for (const label of labels) {
        const ids = sorted.filter((x) => (x.groupLabel ?? '') === label).map((x) => x.id);
        for (const [ri, round] of roundRobinFixtures(ids).entries()) {
          for (const p of round) await insertMatch(tx, { tournamentId: t.id, stageId: first.id, round: ri + 1, slot: slot++, teamAId: p.teamA, teamBId: p.teamB, bo: t.settings.groupBo, label: label || null });
        }
      }
    }
    if (first.type === 'PLAYOFF') {
      const seeded = [...teams].sort((a, b) => (a.seed ?? 0) - (b.seed ?? 0)).map((x) => x.id);
      await createBracket(tx, t.id, first.id, seeded, t.settings);
    }
    await activity(tx, 'tournament', `${t.name} has started!`, `${t.name} стартував!`, '/tournament', t.id);
    await audit(tx, actor, 'tournament.start', 'tournament', t.id, { status: t.status }, { status: 'ONGOING', stages: stages.map((x) => x.type) });
  });
}

// ---------- Swiss ----------
export async function previewSwissRound(tournamentId: string) {
  const data = await loadTournamentData(tournamentId);
  const stage = data.stages.find((s) => s.type === 'SWISS');
  if (!stage || stage.status !== 'ACTIVE') fail(400, 'no_active_swiss');
  const matches = data.matches.filter((m) => m.stageId === stage!.id && m.status !== 'CANCELLED');
  const lastRound = Math.max(0, ...matches.map((m) => m.round));
  if (matches.some((m) => !m.result)) fail(400, 'round_not_finished');
  const cfg = swissCfg(data.tournament.settings);
  const st = groupStandings(data)!;
  if (st.finished || lastRound >= cfg.rounds) fail(400, 'swiss_finished');
  const teams = approvedTeams(data);
  const played = playedFromMatches(matches);
  let pairings: Pairing[];
  try { pairings = swissPairings(teams, played, cfg, lastRound + 1); } catch (e) { fail(400, (e as Error).message); }
  const byId = new Map(st.rows.map((r) => [r.teamId, r]));
  return {
    round: lastRound + 1,
    pairings: pairings!.map((p) => ({
      ...p, bo: lastRound + 1 === 1 ? data.tournament.settings.groupBo
        : swissMatchBo(byId.get(p.teamA)!, byId.get(p.teamB)!, cfg, data.tournament.settings.groupBo, data.tournament.settings.decidingBo),
      teamAName: teamName(data, p.teamA), teamBName: teamName(data, p.teamB),
    })),
  };
}

export async function confirmSwissRound(actor: Actor, tournamentId: string, round: number, pairings: { teamA: string; teamB: string; bo: number; scheduledAt?: Date | null }[], allowRematch = false) {
  const data = await loadTournamentData(tournamentId);
  const preview = await previewSwissRound(tournamentId);
  if (round !== preview.round) fail(400, 'round_mismatch');
  const stage = data.stages.find((s) => s.type === 'SWISS')!;
  const expected = new Set(preview.pairings.flatMap((p) => [p.teamA, p.teamB]));
  const got = pairings.flatMap((p) => [p.teamA, p.teamB]);
  if (got.length !== expected.size || new Set(got).size !== got.length || got.some((x) => !expected.has(x))) fail(400, 'pairing_teams_mismatch');
  const met = new Set(playedFromMatches(data.matches.filter((m) => m.stageId === stage.id)).map((m) => [m.teamA, m.teamB].sort().join('|')));
  if (!allowRematch && pairings.some((p) => met.has([p.teamA, p.teamB].sort().join('|')))) fail(400, 'rematch_not_allowed');
  const st = groupStandings(data)!;
  const rec = new Map(st.rows.map((r) => [r.teamId, `${r.wins}-${r.losses}`]));
  const proposed = new Set(preview.pairings.map((p) => [p.teamA, p.teamB].sort().join('|')));
  // Manual edits must keep teams with equal records together (floats from the generator are allowed).
  if (round > 1 && !allowRematch && pairings.some((p) => rec.get(p.teamA) !== rec.get(p.teamB) && !proposed.has([p.teamA, p.teamB].sort().join('|')))) fail(400, 'pairing_records_differ');
  await db.transaction(async (tx) => {
    for (const [i, p] of pairings.entries()) {
      if (![1, 3, 5].includes(p.bo)) fail(400, 'invalid_bo');
      await insertMatch(tx, { tournamentId, stageId: stage.id, round, slot: i, teamAId: p.teamA, teamBId: p.teamB, bo: p.bo, scheduledAt: p.scheduledAt || null, label: rec.get(p.teamA) ?? null });
    }
    await activity(tx, 'pairings', `Swiss round ${round} pairings are out`, `Пари ${round}-го раунду швейцарки опубліковано`, '/tournament', tournamentId);
    await audit(tx, actor, 'swiss.confirm_round', 'tournament', tournamentId, null, { round, pairings });
    // Tell players about their next match.
    for (const p of pairings) await notifyTeams(tx, data, [p.teamA, p.teamB], 'match', `Round ${round}: ${teamName(data, p.teamA)} vs ${teamName(data, p.teamB)}`, 'Your next match is scheduled.', '/matches');
  });
}

async function notifyTeams(tx: Tx, data: TournamentData, teamIds: (string | null)[], type: string, title: string, body: string, link: string) {
  for (const t of data.teams.filter((x) => teamIds.includes(x.id))) {
    for (const m of t.members.filter((x) => x.active)) await notify(tx, m.player.userId, type, title, body, link);
  }
}

// ---------- Playoffs ----------
async function createBracket(tx: Tx, tournamentId: string, stageId: string, seeded: string[], s: Settings) {
  const bracket = buildBracket(seeded, s.thirdPlaceMatch);
  const ids = new Map<string, string>();
  // Insert later rounds first so links can reference them.
  for (const m of [...bracket].sort((a, b) => b.round - a.round || Number(a.isThirdPlace) - Number(b.isThirdPlace))) {
    const row = await insertMatch(tx, {
      tournamentId, stageId, round: m.round, slot: m.isThirdPlace ? 99 : m.slot, label: m.label, teamAId: m.teamA, teamBId: m.teamB,
      bo: m.isFinal ? s.finalBo : s.playoffBo, isFinal: m.isFinal, isThirdPlace: m.isThirdPlace,
      nextMatchId: m.next ? ids.get(m.next.key) : null, nextSlot: m.next?.slot ?? null,
      loserNextMatchId: m.loserNext ? ids.get(m.loserNext.key) : null, loserNextSlot: m.loserNext?.slot ?? null,
    });
    ids.set(m.key, row.id);
  }
}

export async function generatePlayoffs(actor: Actor, tournamentId: string) {
  const data = await loadTournamentData(tournamentId);
  const stage = data.stages.find((s) => s.type === 'PLAYOFF');
  if (!stage) fail(400, 'no_playoff_stage');
  if (data.matches.some((m) => m.stageId === stage!.id)) fail(400, 'playoffs_exist');
  const st = groupStandings(data);
  if (!st || !st.finished) fail(400, 'group_stage_not_finished');
  const slots = data.tournament.settings.qualificationSlots;
  let qualified = st!.type === 'SWISS' ? st!.rows.filter((r) => r.status === 'qualified') : st!.rows.slice(0, slots);
  if (st!.groups && st!.groups.length > 1) {
    // Cross seeding: A1, B1, A2, B2 … so the bracket pairs A1–B2 and B1–A2.
    const per = Math.max(1, Math.floor(slots / st!.groups.length));
    qualified = [];
    for (let k = 0; k < per; k++) for (const g of st!.groups) if (g.rows[k]) qualified.push(g.rows[k]);
  }
  if (qualified.length < 2) fail(400, 'not_enough_teams');
  await db.transaction(async (tx) => {
    await createBracket(tx, tournamentId, stage!.id, qualified.map((r) => r.teamId), data.tournament.settings);
    const group = groupStage(data)!;
    await tx.update(schema.tournamentStages).set({ status: 'COMPLETED' }).where(eq(schema.tournamentStages.id, group.id));
    await tx.update(schema.tournamentStages).set({ status: 'ACTIVE' }).where(eq(schema.tournamentStages.id, stage!.id));
    await activity(tx, 'playoffs', 'The playoff bracket is set', 'Сітку плей-офф сформовано', '/tournament#bracket', tournamentId);
    await audit(tx, actor, 'playoffs.generate', 'tournament', tournamentId, null, { qualified: qualified.map((q) => q.teamId) });
    await notifyTeams(tx, data, qualified.map((q) => q.teamId), 'tournament', 'Qualified for the playoffs!', 'Your team made it to the bracket.', '/tournament#bracket');
  });
}

// ---------- Match lifecycle ----------
async function lockMatch(tx: Tx, matchId: string) {
  const [m] = await tx.select().from(schema.matches).where(eq(schema.matches.id, matchId)).for('update');
  if (!m) fail(404, 'match_not_found');
  return m;
}

export type MatchPatch = {
  scheduledAt?: Date | null; status?: 'UPCOMING' | 'LIVE' | 'POSTPONED'; lobbyUrl?: string | null; notes?: string | null;
  bo?: number; predictionsOpen?: boolean; teamAId?: string | null; teamBId?: string | null;
};

export async function updateMatch(actor: Actor, matchId: string, patch: MatchPatch, reason?: string) {
  return db.transaction(async (tx) => {
    const m = await lockMatch(tx, matchId);
    if (m.status === 'COMPLETED' || m.status === 'CANCELLED') fail(400, 'match_closed');
    if ((patch.teamAId !== undefined || patch.teamBId !== undefined) && m.status !== 'UPCOMING') fail(400, 'match_started');
    if (patch.bo && ![1, 3, 5].includes(patch.bo)) fail(400, 'invalid_bo');
    const touchesTeams = patch.teamAId !== undefined || patch.teamBId !== undefined || (patch.bo && patch.bo !== m.bo);
    if (touchesTeams) {
      const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.predictions).where(eq(schema.predictions.matchId, matchId));
      if (n > 0) await refundMatchPredictions(tx, actor, matchId, 'Match line-up or format changed');
      await voidExpressLegsForMatch(tx, actor, matchId);
    }
    const next: Partial<typeof schema.matches.$inferInsert> = { ...patch, updatedAt: new Date() };
    if (patch.status === 'LIVE' && !m.startedAt) next.startedAt = new Date();
    const [after] = await tx.update(schema.matches).set(next).where(eq(schema.matches.id, matchId)).returning();
    await audit(tx, actor, 'match.update', 'match', matchId, m, after, reason);
    if (patch.status === 'LIVE' && m.status !== 'LIVE') {
      const tA = m.teamAId ? (await tx.select().from(schema.teams).where(eq(schema.teams.id, m.teamAId)))[0] : null;
      const tB = m.teamBId ? (await tx.select().from(schema.teams).where(eq(schema.teams.id, m.teamBId)))[0] : null;
      await activity(tx, 'live', `LIVE: ${tA?.name ?? 'TBD'} vs ${tB?.name ?? 'TBD'}`, `НАЖИВО: ${tA?.name ?? 'TBD'} проти ${tB?.name ?? 'TBD'}`, `/matches/${matchId}`, m.tournamentId);
    }
    return after;
  });
}

export async function setForfeit(actor: Actor, matchId: string, winnerId: string, reason: string) {
  if (!reason?.trim()) fail(400, 'reason_required');
  await db.transaction(async (tx) => {
    const m = await lockMatch(tx, matchId);
    if (m.status === 'COMPLETED' || m.status === 'CANCELLED') fail(400, 'match_closed');
    if (winnerId !== m.teamAId && winnerId !== m.teamBId) fail(400, 'invalid_winner');
    await tx.delete(schema.matchMaps).where(eq(schema.matchMaps.matchId, matchId));
    const need = mapsToWin(m.bo);
    for (let i = 1; i <= need; i++) {
      await tx.insert(schema.matchMaps).values({ matchId, order: i, mapName: 'Forfeit', scoreA: winnerId === m.teamAId ? 1 : 0, scoreB: winnerId === m.teamBId ? 1 : 0, source: 'FORFEIT' });
    }
    await tx.update(schema.matches).set({ isForfeit: true, notes: reason, updatedAt: new Date() }).where(eq(schema.matches.id, matchId));
    await audit(tx, actor, 'match.forfeit', 'match', matchId, null, { winnerId }, reason);
  });
  return confirmResult(actor, matchId);
}

export async function cancelMatch(actor: Actor, matchId: string, reason: string) {
  if (!reason?.trim()) fail(400, 'reason_required');
  await db.transaction(async (tx) => {
    const m = await lockMatch(tx, matchId);
    if (m.status === 'COMPLETED' || m.status === 'CANCELLED') fail(400, 'match_closed');
    const [stage] = await tx.select().from(schema.tournamentStages).where(eq(schema.tournamentStages.id, m.stageId));
    if (stage.type === 'PLAYOFF') fail(400, 'cannot_cancel_playoff');
    await tx.update(schema.matches).set({ status: 'CANCELLED', updatedAt: new Date() }).where(eq(schema.matches.id, matchId));
    const refunded = await refundMatchPredictions(tx, actor, matchId, `Match cancelled: ${reason}`);
    await voidExpressLegsForMatch(tx, actor, matchId);
    await audit(tx, actor, 'match.cancel', 'match', matchId, { status: m.status }, { status: 'CANCELLED', refunded }, reason);
  });
}

// Confirms the series result: progression, prediction settlement, stats, awards, achievements, rankings.
export async function confirmResult(actor: Actor, matchId: string) {
  const [pre] = await db.select().from(schema.matches).where(eq(schema.matches.id, matchId));
  if (!pre) fail(404, 'match_not_found');
  const before = await loadTournamentData(pre.tournamentId);
  const s = await getSettings();
  const forms = buildTeamForms(before);
  const fullBefore = before.matches.find((x) => x.id === matchId)!;
  const prob = marketsFor(before, forms, fullBefore, s)?.probA ?? null;

  const res = await db.transaction(async (tx) => {
    const m = await lockMatch(tx, matchId);
    if (m.status === 'COMPLETED') fail(400, 'already_confirmed');
    if (m.status === 'CANCELLED') fail(400, 'match_closed');
    if (!m.teamAId || !m.teamBId) fail(400, 'teams_missing');
    const maps = await tx.select().from(schema.matchMaps).where(eq(schema.matchMaps.matchId, matchId)).orderBy(asc(schema.matchMaps.order));
    const sum = seriesSummary({ maps, bo: m.bo, teamAId: m.teamAId, teamBId: m.teamBId });
    if (!sum.decided) fail(400, 'result_not_decided', { need: mapsToWin(m.bo) });
    const loserId = sum.winner === m.teamAId ? m.teamBId : m.teamAId;
    // Series MVP: best rating over the series among players with stats.
    const stats = await tx.select().from(schema.playerMatchStats).where(eq(schema.playerMatchStats.matchId, matchId));
    const byPlayer = new Map<string, { r: number; rounds: number }>();
    for (const st of stats) {
      if (!st.playerId) continue;
      const cur = byPlayer.get(st.playerId) || { r: 0, rounds: 0 };
      cur.r += st.rating * st.rounds; cur.rounds += st.rounds;
      byPlayer.set(st.playerId, cur);
    }
    const mvp = [...byPlayer.entries()].map(([id, v]) => ({ id, rating: v.rounds ? v.r / v.rounds : 0 })).sort((a, b) => b.rating - a.rating)[0];
    await tx.insert(schema.matchResults).values({
      matchId, winnerId: sum.winner!, mapsA: sum.mapsA, mapsB: sum.mapsB, roundsA: sum.roundsA, roundsB: sum.roundsB,
      isForfeit: maps.some((x) => x.source === 'FORFEIT'), confirmedById: actor.id,
    });
    const [after] = await tx.update(schema.matches).set({
      status: 'COMPLETED', winnerId: sum.winner, mapsA: sum.mapsA, mapsB: sum.mapsB, completedAt: new Date(), predictionsOpen: false,
      mvpPlayerId: mvp?.id ?? null, preMatchProbA: prob, startedAt: m.startedAt ?? new Date(), updatedAt: new Date(),
    }).where(eq(schema.matches.id, matchId)).returning();
    // Bracket progression.
    if (m.nextMatchId) await tx.update(schema.matches).set(m.nextSlot === 'A' ? { teamAId: sum.winner } : { teamBId: sum.winner }).where(eq(schema.matches.id, m.nextMatchId));
    if (m.loserNextMatchId) await tx.update(schema.matches).set(m.loserNextSlot === 'A' ? { teamAId: loserId } : { teamBId: loserId }).where(eq(schema.matches.id, m.loserNextMatchId));
    const settled = await settleMatchPredictions(tx, actor, { ...after, winnerId: sum.winner }, maps);
    await settleExpressLegsForMatch(tx, actor, { ...after, winnerId: sum.winner }, maps);
    await autoSettleProps(tx, actor, matchId);
    const wName = teamName(before, sum.winner), lName = teamName(before, loserId);
    await activity(tx, 'result', `${wName} beat ${lName} ${sum.mapsA > sum.mapsB ? `${sum.mapsA}-${sum.mapsB}` : `${sum.mapsB}-${sum.mapsA}`}`,
      `${wName} перемогли ${lName} ${Math.max(sum.mapsA, sum.mapsB)}-${Math.min(sum.mapsA, sum.mapsB)}`, `/matches/${matchId}`, m.tournamentId);
    if (mvp) {
      const [p] = await tx.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.id, mvp.id));
      await activity(tx, 'mvp', `${p.nickname} is the match MVP (${mvp.rating.toFixed(2)})`, `${p.nickname} — MVP матчу (${mvp.rating.toFixed(2)})`, `/players/${p.id}`, m.tournamentId);
      await notify(tx, p.userId, 'mvp', 'You are the match MVP!', `${wName} vs ${lName}`, `/matches/${matchId}`);
    }
    await notifyTeams(tx, before, [m.teamAId, m.teamBId], 'result', `Result: ${wName} won`, `${wName} ${Math.max(sum.mapsA, sum.mapsB)}-${Math.min(sum.mapsA, sum.mapsB)} ${lName}`, `/matches/${matchId}`);
    await audit(tx, actor, 'match.confirm', 'match', matchId, { status: m.status }, { winner: sum.winner, mapsA: sum.mapsA, mapsB: sum.mapsB, settled });
    await maybeCompleteTournament(tx, actor, m.tournamentId);
    return { winnerId: sum.winner, settled };
  });
  await refreshDerived(pre.tournamentId);
  return res;
}

async function maybeCompleteTournament(tx: Tx, actor: Actor, tournamentId: string) {
  const [t] = await tx.select().from(schema.tournaments).where(eq(schema.tournaments.id, tournamentId));
  if (t.status === 'COMPLETED') return;
  const stages = await tx.select().from(schema.tournamentStages).where(eq(schema.tournamentStages.tournamentId, tournamentId)).orderBy(asc(schema.tournamentStages.order));
  const last = stages[stages.length - 1];
  const ms = await tx.select().from(schema.matches).where(eq(schema.matches.stageId, last.id));
  if (!ms.length || ms.some((m) => m.status !== 'COMPLETED' && m.status !== 'CANCELLED')) return;
  let champion: string | null = null, runnerUp: string | null = null, third: string | null = null;
  if (last.type === 'PLAYOFF') {
    const final = ms.find((m) => m.isFinal)!;
    champion = final.winnerId; runnerUp = final.winnerId === final.teamAId ? final.teamBId : final.teamAId;
    const tp = ms.find((m) => m.isThirdPlace);
    third = tp?.winnerId ?? null;
  } else {
    const data = await loadTournamentData(tournamentId, tx);
    const rows = groupStandings(data)!.rows;
    [champion, runnerUp, third] = [rows[0]?.teamId ?? null, rows[1]?.teamId ?? null, rows[2]?.teamId ?? null];
  }
  await tx.update(schema.tournaments).set({ status: 'COMPLETED', championTeamId: champion, runnerUpTeamId: runnerUp, thirdTeamId: third, completedAt: new Date() })
    .where(eq(schema.tournaments.id, tournamentId));
  await tx.update(schema.tournamentStages).set({ status: 'COMPLETED' }).where(eq(schema.tournamentStages.tournamentId, tournamentId));
  if (champion) {
    await settleChampionPredictions(tx, actor, tournamentId, champion);
    const [team] = await tx.select().from(schema.teams).where(eq(schema.teams.id, champion));
    await activity(tx, 'champion', `${team.name} are the champions of ${t.name}!`, `${team.name} — чемпіони ${t.name}!`, '/hall-of-fame', tournamentId);
  }
  await audit(tx, actor, 'tournament.complete', 'tournament', tournamentId, null, { champion, runnerUp, third });
}

// Reopening is allowed only while nothing depends on the result yet.
export async function reopenResult(actor: Actor, matchId: string, reason: string) {
  if (!reason?.trim()) fail(400, 'reason_required');
  const res = await db.transaction(async (tx) => {
    const m = await lockMatch(tx, matchId);
    if (m.status !== 'COMPLETED') fail(400, 'not_confirmed');
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.predictions).where(eq(schema.predictions.matchId, matchId));
    if (n > 0) fail(400, 'reopen_has_predictions');
    const [t] = await tx.select().from(schema.tournaments).where(eq(schema.tournaments.id, m.tournamentId));
    if (t.status === 'COMPLETED') fail(400, 'tournament_completed');
    for (const [nextId, slot] of [[m.nextMatchId, m.nextSlot], [m.loserNextMatchId, m.loserNextSlot]] as const) {
      if (!nextId) continue;
      const [nm] = await tx.select().from(schema.matches).where(eq(schema.matches.id, nextId));
      if (nm.status !== 'UPCOMING' && nm.status !== 'POSTPONED') fail(400, 'next_match_started');
      await tx.update(schema.matches).set(slot === 'A' ? { teamAId: null } : { teamBId: null }).where(eq(schema.matches.id, nextId));
    }
    const [stage] = await tx.select().from(schema.tournamentStages).where(eq(schema.tournamentStages.id, m.stageId));
    if (stage.type === 'SWISS') {
      const later = await tx.select().from(schema.matches).where(and(eq(schema.matches.stageId, stage.id), sql`${schema.matches.round} > ${m.round}`, ne(schema.matches.status, 'CANCELLED')));
      if (later.length) fail(400, 'next_round_generated');
    }
    await tx.delete(schema.matchResults).where(eq(schema.matchResults.matchId, matchId));
    await tx.update(schema.matches).set({ status: 'LIVE', winnerId: null, completedAt: null, mvpPlayerId: null, mvpApproved: false, updatedAt: new Date() }).where(eq(schema.matches.id, matchId));
    await audit(tx, actor, 'match.reopen', 'match', matchId, { status: 'COMPLETED', winner: m.winnerId }, { status: 'LIVE' }, reason);
    return m.tournamentId;
  });
  await refreshDerived(res);
}

export async function approveMvp(actor: Actor, matchId: string, playerId: string) {
  await db.transaction(async (tx) => {
    const m = await lockMatch(tx, matchId);
    if (m.status !== 'COMPLETED') fail(400, 'not_confirmed');
    const played = await tx.select().from(schema.playerMatchStats).where(and(eq(schema.playerMatchStats.matchId, matchId), eq(schema.playerMatchStats.playerId, playerId)));
    if (!played.length) fail(400, 'player_not_in_match');
    await tx.update(schema.matches).set({ mvpPlayerId: playerId, mvpApproved: true }).where(eq(schema.matches.id, matchId));
    await audit(tx, actor, 'match.mvp_approve', 'match', matchId, { mvp: m.mvpPlayerId, approved: m.mvpApproved }, { mvp: playerId, approved: true });
  });
  await refreshDerived(( await db.select().from(schema.matches).where(eq(schema.matches.id, matchId)))[0].tournamentId);
}

// Lock predictions automatically for matches whose start time has passed (called opportunistically on reads).
export async function autoLockStartedMatches() {
  await db.update(schema.matches).set({ predictionsOpen: false })
    .where(and(eq(schema.matches.predictionsOpen, true), sql`${schema.matches.scheduledAt} <= now()`, inArray(schema.matches.status, ['UPCOMING', 'POSTPONED'])));
}

export { SYSTEM };
