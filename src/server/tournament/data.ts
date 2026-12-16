// Read model for one tournament: teams with rosters, stages, matches with maps, results and per-map player rows.
import { asc, eq, inArray } from 'drizzle-orm';
import { db, schema, type Executor } from '@/db';
import type { MapRow } from '../stats/calc';
import { mapsToWin, type PlayedMatch } from './formats';

export type TeamFull = typeof schema.teams.$inferSelect & {
  members: (typeof schema.teamMembers.$inferSelect & { player: typeof schema.playerProfiles.$inferSelect })[];
};
export type MatchFull = typeof schema.matches.$inferSelect & {
  maps: (typeof schema.matchMaps.$inferSelect)[];
  result: typeof schema.matchResults.$inferSelect | null;
  stage: typeof schema.tournamentStages.$inferSelect;
  props: (typeof schema.matchProps.$inferSelect)[];
};
export type StatRow = typeof schema.playerMatchStats.$inferSelect;

export async function loadTournamentData(tournamentId: string, ex: Executor = db) {
  const [tournament] = await ex.select().from(schema.tournaments).where(eq(schema.tournaments.id, tournamentId));
  const teamRows = await ex.select().from(schema.teams).where(eq(schema.teams.tournamentId, tournamentId)).orderBy(asc(schema.teams.seed), asc(schema.teams.createdAt));
  const teamIds = teamRows.map((t) => t.id);
  const memberRows = teamIds.length
    ? await ex.select({ m: schema.teamMembers, p: schema.playerProfiles }).from(schema.teamMembers)
      .innerJoin(schema.playerProfiles, eq(schema.playerProfiles.id, schema.teamMembers.playerId))
      .where(inArray(schema.teamMembers.teamId, teamIds))
    : [];
  const teams: TeamFull[] = teamRows.map((t) => ({ ...t, members: memberRows.filter((r) => r.m.teamId === t.id).map((r) => ({ ...r.m, player: r.p })) }));
  const stages = await ex.select().from(schema.tournamentStages).where(eq(schema.tournamentStages.tournamentId, tournamentId)).orderBy(asc(schema.tournamentStages.order));
  const matchRows = await ex.select().from(schema.matches).where(eq(schema.matches.tournamentId, tournamentId)).orderBy(asc(schema.matches.round), asc(schema.matches.slot));
  const ids = matchRows.map((m) => m.id);
  const maps = ids.length ? await ex.select().from(schema.matchMaps).where(inArray(schema.matchMaps.matchId, ids)).orderBy(asc(schema.matchMaps.order)) : [];
  const results = ids.length ? await ex.select().from(schema.matchResults).where(inArray(schema.matchResults.matchId, ids)) : [];
  const stats = ids.length ? await ex.select().from(schema.playerMatchStats).where(inArray(schema.playerMatchStats.matchId, ids)) : [];
  const props = ids.length ? await ex.select().from(schema.matchProps).where(inArray(schema.matchProps.matchId, ids)) : [];
  const steamIds = memberRows.map((r) => r.p.steamAccountId).filter(Boolean) as string[];
  const steamRows = steamIds.length ? await ex.select({ id: schema.steamAccounts.id, minutes: schema.steamAccounts.cs2Minutes }).from(schema.steamAccounts).where(inArray(schema.steamAccounts.id, steamIds)) : [];
  const steamMinutes = new Map<string, number>();
  for (const r of memberRows) { const m = steamRows.find((x) => x.id === r.p.steamAccountId)?.minutes; if (m != null) steamMinutes.set(r.p.id, m); }
  const matches: MatchFull[] = matchRows.map((m) => ({
    ...m, maps: maps.filter((x) => x.matchId === m.id), result: results.find((r) => r.matchId === m.id) || null,
    props: props.filter((x) => x.matchId === m.id),
    stage: stages.find((s) => s.id === m.stageId)!,
  }));
  return { tournament, teams, stages, matches, stats, steamMinutes };
}
export type TournamentData = Awaited<ReturnType<typeof loadTournamentData>>;

export function seriesSummary(match: Pick<MatchFull, 'maps' | 'bo' | 'teamAId' | 'teamBId'>) {
  let mapsA = 0, mapsB = 0, roundsA = 0, roundsB = 0;
  for (const m of match.maps) {
    if (m.source !== 'FORFEIT') { roundsA += m.scoreA; roundsB += m.scoreB; }
    if (m.scoreA > m.scoreB) mapsA++; else if (m.scoreB > m.scoreA) mapsB++;
  }
  const need = mapsToWin(match.bo);
  const winner = mapsA >= need ? match.teamAId : mapsB >= need ? match.teamBId : null;
  return { mapsA, mapsB, roundsA, roundsB, winner, decided: !!winner };
}

export function playedFromMatches(matches: MatchFull[]): PlayedMatch[] {
  return matches.filter((m) => m.result && m.teamAId && m.teamBId).map((m) => ({
    teamA: m.teamAId!, teamB: m.teamBId!, winner: m.result!.winnerId, round: m.round,
    roundsA: m.result!.roundsA, roundsB: m.result!.roundsB, mapsA: m.result!.mapsA, mapsB: m.result!.mapsB,
  }));
}

// Per-map stat rows for confirmed matches only (unconfirmed results do not count towards stats and awards).
export function mapRowsFor(data: TournamentData, opts: { includeUnconfirmed?: boolean } = {}): MapRow[] {
  const byMatch = new Map(data.matches.map((m) => [m.id, m]));
  const out: MapRow[] = [];
  for (const s of data.stats) {
    const match = byMatch.get(s.matchId);
    if (!match || !s.playerId) continue;
    if (!match.result && !opts.includeUnconfirmed) continue;
    const map = match.maps.find((x) => x.id === s.mapId);
    if (!map || map.source === 'FORFEIT') continue;
    const teamId = s.side === 'A' ? match.teamAId : match.teamBId;
    const mapWon = s.side === 'A' ? map.scoreA > map.scoreB : map.scoreB > map.scoreA;
    out.push({
      playerId: s.playerId, teamId: teamId || s.teamId, matchId: s.matchId, mapId: s.mapId, rounds: s.rounds, mapWon,
      matchWon: match.result ? match.result.winnerId === teamId : null,
      kills: s.kills, deaths: s.deaths, assists: s.assists, adr: s.adr, hsPct: s.hsPct,
      firstKills: s.firstKills, firstDeaths: s.firstDeaths, clutchesWon: s.clutchesWon, multiKills: s.multiKills,
      pistolRoundKills: s.pistolRoundKills, pistolRounds: s.rounds >= 13 ? 2 : 1,
      awpKills: s.awpKills, rifleKills: s.rifleKills, pistolKills: s.pistolKills, utilityDamage: s.utilityDamage,
      rating: s.rating, playedAt: match.completedAt,
    });
  }
  return out;
}

export function teamName(data: TournamentData, id: string | null | undefined) {
  return data.teams.find((t) => t.id === id)?.name ?? 'TBD';
}

