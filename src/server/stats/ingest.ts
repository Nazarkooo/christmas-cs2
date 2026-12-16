// Getting map results and player statistics into a match: FastCup (fetch or pasted HTML) or manual entry.
// Every import is validated, de-duplicated by FastCup key, logged in integration_sync_logs and audited.
import { and, asc, eq } from 'drizzle-orm';
import { parse } from 'node-html-parser';
import { db, schema, type Tx } from '@/db';
import { audit, syncLog, type Actor } from '../audit';
import { fail } from '../errors';
import { assignSide, sideScore, type RosterPlayer } from '../fastcup/match-players';
import { isValidScore, ParseError, parseMatchId, parseStatsDocument, statsPageUrl, type FcMap } from '../fastcup/parse';
import { pistolRoundKills, rating1 } from './calc';
import { refreshDerived } from './derived';
import type { RoundRecord } from '@/db/schema';

async function lockOpenMatch(tx: Tx, matchId: string) {
  const [m] = await tx.select().from(schema.matches).where(eq(schema.matches.id, matchId)).for('update');
  if (!m) fail(404, 'match_not_found');
  if (m.status === 'CANCELLED') fail(400, 'match_closed');
  if (!m.teamAId || !m.teamBId) fail(400, 'teams_missing');
  return m;
}

async function roster(tx: Tx, teamId: string): Promise<RosterPlayer[]> {
  const rows = await tx.select({ p: schema.playerProfiles }).from(schema.teamMembers)
    .innerJoin(schema.playerProfiles, eq(schema.playerProfiles.id, schema.teamMembers.playerId))
    .where(and(eq(schema.teamMembers.teamId, teamId), eq(schema.teamMembers.active, true)));
  return rows.map(({ p }) => ({ id: p.id, nickname: p.nickname, fullName: p.fullName, fastcupIds: p.fastcupIds }));
}

// Server-side fetch of the public stats page. FastCup may block datacenter requests — then use paste/bookmarklet.
export async function fetchFastcupHtml(url: string) {
  const page = statsPageUrl(url);
  if (!page) fail(400, 'fastcup_url_invalid');
  let res: Response;
  try {
    res = await fetch(page!, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', Accept: 'text/html', 'Accept-Language': 'en,uk;q=0.8' },
      signal: AbortSignal.timeout(10000),
    });
  } catch { fail(502, 'fastcup_unreachable'); }
  if (!res!.ok) fail(502, 'fastcup_http_error', { status: res!.status });
  return { html: await res!.text(), page: page! };
}

export function parseFastcupHtml(html: string, url: string): FcMap {
  try { return parseStatsDocument(parse(html), { url }); } catch (e) {
    if (e instanceof ParseError) fail(400, e.message);
    throw e;
  }
}

export async function importFastcupMap(actor: Actor, matchId: string, input: { url: string; html?: string; swap?: boolean }) {
  if (!parseMatchId(input.url)) fail(400, 'fastcup_url_invalid');
  let parsed: FcMap;
  try {
    const html = input.html ?? (await fetchFastcupHtml(input.url)).html;
    parsed = parseFastcupHtml(html, input.url);
    if (!parsed.finished) fail(400, 'fastcup_not_finished');
    if (!isValidScore(parsed.score[0], parsed.score[1])) fail(400, 'invalid_score');
  } catch (e) {
    await syncLog(undefined, { provider: 'FASTCUP', action: 'import', status: 'ERROR', matchId, externalId: input.url, message: (e as Error).message, actorId: actor.id });
    throw e;
  }
  const result = await db.transaction(async (tx) => {
    const m = await lockOpenMatch(tx, matchId);
    if (m.status === 'COMPLETED') fail(400, 'already_confirmed');
    if (parsed.fastcupKey) {
      const [dupe] = await tx.select().from(schema.matchMaps).where(eq(schema.matchMaps.fastcupKey, parsed.fastcupKey));
      if (dupe) {
        await syncLog(tx, { provider: 'FASTCUP', action: 'import', status: 'DUPLICATE', matchId, externalId: parsed.fastcupKey, message: 'Map already imported', actorId: actor.id });
        fail(409, 'fastcup_duplicate');
      }
    }
    const [rA, rB] = [await roster(tx, m.teamAId!), await roster(tx, m.teamBId!)];
    // Which FastCup side is team A? Compare recognised players on both orientations.
    const straight = sideScore(parsed.sides[0].players, rA) + sideScore(parsed.sides[1].players, rB);
    const crossed = sideScore(parsed.sides[0].players, rB) + sideScore(parsed.sides[1].players, rA);
    let side0IsA = straight >= crossed;
    if (input.swap) side0IsA = !side0IsA;
    const recognised = Math.max(straight, crossed);
    const sideA = parsed.sides[side0IsA ? 0 : 1].players, sideB = parsed.sides[side0IsA ? 1 : 0].players;
    const existing = await tx.select().from(schema.matchMaps).where(eq(schema.matchMaps.matchId, matchId)).orderBy(asc(schema.matchMaps.order));
    if (existing.length >= m.bo) fail(400, 'all_maps_entered');
    const rounds: RoundRecord[] = parsed.rounds.map((r) => ({
      n: r.n, winner: (r.winner === 0) === side0IsA ? 'A' : 'B', reason: r.reason,
      sideA: side0IsA ? r.side0 : (r.side0 === 'CT' ? 'T' : 'CT'),
      killsA: side0IsA ? r.kills0 : r.kills1, killsB: side0IsA ? r.kills1 : r.kills0,
    }));
    const [map] = await tx.insert(schema.matchMaps).values({
      matchId, order: existing.length + 1, mapName: parsed.map, source: 'FASTCUP', fastcupKey: parsed.fastcupKey, fastcupUrl: parsed.url,
      scoreA: parsed.score[side0IsA ? 0 : 1], scoreB: parsed.score[side0IsA ? 1 : 0], rounds,
    }).returning();
    const total = map.scoreA + map.scoreB;
    const unmatched: string[] = [];
    for (const [side, players, ros, teamId] of [['A', sideA, rA, m.teamAId], ['B', sideB, rB, m.teamBId]] as const) {
      const assigned = assignSide(players, ros);
      for (const [i, p] of players.entries()) {
        const playerId = assigned[i];
        if (!playerId) unmatched.push(p.nick);
        await tx.insert(schema.playerMatchStats).values({
          mapId: map.id, matchId, playerId, teamId, side, sourceNick: p.nick, fastcupProfileId: p.profileId, isSubstitute: !playerId,
          rounds: total, kills: p.k, deaths: p.d, assists: p.a, adr: p.adr, hsPct: p.hs,
          firstKills: p.fk, firstDeaths: p.fd, clutchesWon: p.cl.reduce((s, x) => s + x, 0), multiKills: p.mk,
          pistolRoundKills: rounds.length ? pistolRoundKills(rounds, side, p.nick) : null,
          rating: rating1(p.k, p.d, total, p.mk),
        });
        if (playerId && p.profileId) await learnFastcupId(tx, playerId, p.profileId);
      }
    }
    await syncLog(tx, { provider: 'FASTCUP', action: 'import', status: 'SUCCESS', matchId, externalId: parsed.fastcupKey, message: `${parsed.map} ${map.scoreA}-${map.scoreB}; recognised ${recognised}/10${unmatched.length ? `; unmatched: ${unmatched.join(', ')}` : ''}`, actorId: actor.id });
    await audit(tx, actor, 'match.map_import', 'match', matchId, null, { map: parsed.map, scoreA: map.scoreA, scoreB: map.scoreB, fastcup: parsed.fastcupKey });
    if (m.status === 'UPCOMING' || m.status === 'POSTPONED') await tx.update(schema.matches).set({ status: 'LIVE', startedAt: m.startedAt ?? new Date(), predictionsOpen: false }).where(eq(schema.matches.id, matchId));
    return { mapId: map.id, map: parsed.map, scoreA: map.scoreA, scoreB: map.scoreB, recognised, unmatched };
  });
  return result;
}

async function learnFastcupId(tx: Tx, playerId: string, profileId: string) {
  const [p] = await tx.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.id, playerId));
  if (!p.fastcupIds.includes(profileId)) await tx.update(schema.playerProfiles).set({ fastcupIds: [...p.fastcupIds, profileId] }).where(eq(schema.playerProfiles.id, playerId));
}

export type ManualStat = {
  playerId: string | null; side: 'A' | 'B'; nick: string; kills: number; deaths: number; assists: number; adr: number; hsPct: number;
  firstKills?: number | null; firstDeaths?: number | null; clutchesWon?: number | null; multiKills?: number[] | null;
  awpKills?: number | null; rifleKills?: number | null; pistolKills?: number | null; utilityDamage?: number | null; pistolRoundKills?: number | null;
};

export async function addManualMap(actor: Actor, matchId: string, input: { mapName: string; scoreA: number; scoreB: number; stats: ManualStat[]; knifeKills?: number | null; zeusKills?: number | null; fireKills?: number | null }) {
  if (!isValidScore(input.scoreA, input.scoreB)) fail(400, 'invalid_score');
  return db.transaction(async (tx) => {
    const m = await lockOpenMatch(tx, matchId);
    if (m.status === 'COMPLETED') fail(400, 'already_confirmed');
    const existing = await tx.select().from(schema.matchMaps).where(eq(schema.matchMaps.matchId, matchId));
    if (existing.length >= m.bo) fail(400, 'all_maps_entered');
    const [map] = await tx.insert(schema.matchMaps).values({ matchId, order: existing.length + 1, mapName: input.mapName, scoreA: input.scoreA, scoreB: input.scoreB, source: 'MANUAL', knifeKills: input.knifeKills ?? null, zeusKills: input.zeusKills ?? null, fireKills: input.fireKills ?? null }).returning();
    const total = input.scoreA + input.scoreB;
    for (const s of input.stats) {
      if (s.kills < 0 || s.deaths < 0 || s.deaths > total || s.adr < 0 || s.hsPct < 0 || s.hsPct > 100) fail(400, 'invalid_stat', { nick: s.nick });
      await tx.insert(schema.playerMatchStats).values({
        mapId: map.id, matchId, playerId: s.playerId, teamId: s.side === 'A' ? m.teamAId : m.teamBId, side: s.side, sourceNick: s.nick,
        isSubstitute: !s.playerId, rounds: total, kills: s.kills, deaths: s.deaths, assists: s.assists, adr: s.adr, hsPct: s.hsPct,
        firstKills: s.firstKills ?? null, firstDeaths: s.firstDeaths ?? null, clutchesWon: s.clutchesWon ?? null, multiKills: s.multiKills ?? null,
        awpKills: s.awpKills ?? null, rifleKills: s.rifleKills ?? null, pistolKills: s.pistolKills ?? null, utilityDamage: s.utilityDamage ?? null,
        pistolRoundKills: s.pistolRoundKills ?? null, rating: rating1(s.kills, s.deaths, total, s.multiKills ?? null), manuallyCorrected: true,
      });
    }
    await syncLog(tx, { provider: 'FASTCUP', action: 'manual_entry', status: 'SKIPPED', matchId, message: `Manual map ${input.mapName} ${input.scoreA}-${input.scoreB}`, actorId: actor.id });
    await audit(tx, actor, 'match.map_manual', 'match', matchId, null, input);
    if (m.status === 'UPCOMING' || m.status === 'POSTPONED') await tx.update(schema.matches).set({ status: 'LIVE', startedAt: m.startedAt ?? new Date(), predictionsOpen: false }).where(eq(schema.matches.id, matchId));
    return map;
  });
}

export async function deleteMap(actor: Actor, mapId: string, reason: string) {
  if (!reason?.trim()) fail(400, 'reason_required');
  await db.transaction(async (tx) => {
    const [map] = await tx.select().from(schema.matchMaps).where(eq(schema.matchMaps.id, mapId));
    if (!map) fail(404, 'not_found');
    const m = await lockOpenMatch(tx, map.matchId);
    if (m.status === 'COMPLETED') fail(400, 'already_confirmed');
    await tx.delete(schema.matchMaps).where(eq(schema.matchMaps.id, mapId));
    const rest = await tx.select().from(schema.matchMaps).where(eq(schema.matchMaps.matchId, map.matchId)).orderBy(asc(schema.matchMaps.order));
    for (const [i, r] of rest.entries()) await tx.update(schema.matchMaps).set({ order: 1000 + i }).where(eq(schema.matchMaps.id, r.id));
    for (const [i, r] of rest.entries()) await tx.update(schema.matchMaps).set({ order: i + 1 }).where(eq(schema.matchMaps.id, r.id));
    await audit(tx, actor, 'match.map_delete', 'match', map.matchId, { mapName: map.mapName, scoreA: map.scoreA, scoreB: map.scoreB }, null, reason);
  });
}

// Fix orientation when FastCup sides were matched to the wrong teams.
export async function swapMapSides(actor: Actor, mapId: string) {
  await db.transaction(async (tx) => {
    const [map] = await tx.select().from(schema.matchMaps).where(eq(schema.matchMaps.id, mapId));
    if (!map) fail(404, 'not_found');
    const m = await lockOpenMatch(tx, map.matchId);
    if (m.status === 'COMPLETED') fail(400, 'already_confirmed');
    const rounds = map.rounds.map((r) => ({ ...r, winner: r.winner === 'A' ? 'B' : 'A', sideA: r.sideA === 'CT' ? 'T' : 'CT', killsA: r.killsB, killsB: r.killsA } as RoundRecord));
    await tx.update(schema.matchMaps).set({ scoreA: map.scoreB, scoreB: map.scoreA, rounds }).where(eq(schema.matchMaps.id, mapId));
    const stats = await tx.select().from(schema.playerMatchStats).where(eq(schema.playerMatchStats.mapId, mapId));
    const [rA, rB] = [await roster(tx, m.teamAId!), await roster(tx, m.teamBId!)];
    for (const side of ['A', 'B'] as const) {
      const mine = stats.filter((s) => s.side !== side); // rows moving to `side`
      const assigned = assignSide(mine.map((s) => ({ nick: s.sourceNick, profileId: s.fastcupProfileId })), side === 'A' ? rA : rB);
      for (const [i, s] of mine.entries()) {
        await tx.update(schema.playerMatchStats).set({ side, teamId: side === 'A' ? m.teamAId : m.teamBId, playerId: assigned[i], isSubstitute: !assigned[i] }).where(eq(schema.playerMatchStats.id, s.id));
      }
    }
    await audit(tx, actor, 'match.map_swap', 'match', map.matchId, { scoreA: map.scoreA, scoreB: map.scoreB }, { scoreA: map.scoreB, scoreB: map.scoreA });
  });
}

export type StatPatch = Partial<Pick<typeof schema.playerMatchStats.$inferInsert,
  'playerId' | 'isSubstitute' | 'kills' | 'deaths' | 'assists' | 'adr' | 'hsPct' | 'firstKills' | 'firstDeaths' | 'clutchesWon' | 'multiKills'
  | 'awpKills' | 'rifleKills' | 'pistolKills' | 'utilityDamage' | 'pistolRoundKills'>>;

export async function correctStat(actor: Actor, statId: string, patch: StatPatch, reason: string) {
  if (!reason?.trim()) fail(400, 'reason_required');
  const tid = await db.transaction(async (tx) => {
    const [before] = await tx.select().from(schema.playerMatchStats).where(eq(schema.playerMatchStats.id, statId)).for('update');
    if (!before) fail(404, 'not_found');
    const next = { ...before, ...patch };
    if (next.deaths > before.rounds || next.hsPct > 100 || next.kills < 0) fail(400, 'invalid_stat', { nick: before.sourceNick });
    if (patch.playerId) {
      const [member] = await tx.select().from(schema.teamMembers).where(and(eq(schema.teamMembers.playerId, patch.playerId), eq(schema.teamMembers.teamId, before.teamId!)));
      if (!member && !patch.isSubstitute) fail(400, 'player_not_in_team');
      const [p] = await tx.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.id, patch.playerId));
      if (before.fastcupProfileId) await learnFastcupId(tx, p.id, before.fastcupProfileId);
    }
    const [after] = await tx.update(schema.playerMatchStats).set({
      ...patch, isSubstitute: patch.playerId === null ? true : patch.isSubstitute ?? (patch.playerId ? false : before.isSubstitute),
      rating: rating1(next.kills, next.deaths, before.rounds, next.multiKills), manuallyCorrected: true,
    }).where(eq(schema.playerMatchStats.id, statId)).returning();
    await audit(tx, actor, 'stats.correct', 'player_match_stat', statId, before, after, reason);
    const [m] = await tx.select().from(schema.matches).where(eq(schema.matches.id, before.matchId));
    return m.tournamentId;
  });
  await refreshDerived(tid);
}
