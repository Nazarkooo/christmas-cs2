// Read models for pages. One cached "league snapshot" per request; page helpers derive from it.
import 'server-only';
import { and, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { cache } from 'react';
import { db, schema } from '@/db';
import { getCurrentUser } from './auth/current';
import { buildTeamForms, championMarket, marketsFor } from './predictions';
import { getSettings } from './settings';
import { aggregatePlayers, computeAwards, xpForLevel, type PlayerAgg } from './stats/calc';
import { ACHIEVEMENTS } from './stats/achievements';
import { powerRankings } from './stats/derived';
import { getCurrentTournament } from './tournament/current';
import { loadTournamentData, mapRowsFor, type MatchFull, type TournamentData } from './tournament/data';
import { autoLockStartedMatches, groupStandings } from './tournament/engine';

export type PlayerLite = { id: string; nickname: string; fullName: string; avatarUrl: string | null; teamId: string | null; teamName: string | null; teamTag: string | null; freeAgent: boolean; userId: string | null };
export type TeamLite = { id: string; name: string; tag: string; logoUrl: string | null; seed: number | null; status: string; groupLabel: string | null };

const kyivDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(d);

export const league = cache(async () => {
  const tournament = await getCurrentTournament();
  const settings = await getSettings();
  if (!tournament) return null;
  await autoLockStartedMatches().catch(() => undefined);
  const full = await loadTournamentData(tournament.id);
  // Rosters can be hidden from the public before the official start; staff always see them.
  const viewer = settings.publicRosters ? null : await getCurrentUser().catch(() => null);
  const hideRosters = !settings.publicRosters && !(viewer && viewer.permissions.size > 0);
  const data: TournamentData = hideRosters ? { ...full, teams: [], matches: [], stats: [] } : full;
  const rows = mapRowsFor(data);
  const aggs = aggregatePlayers(rows);
  const awards = computeAwards(aggs, settings.awards);
  const forms = buildTeamForms(data);
  const standings = groupStandings(data);
  const power = powerRankings(data, aggs);
  const teams: TeamLite[] = data.teams.map((t) => ({ id: t.id, name: t.name, tag: t.tag, logoUrl: t.logoUrl, seed: t.seed, status: t.status, groupLabel: t.groupLabel }));
  const profiles = await db.select().from(schema.playerProfiles);
  const regs = await db.select({ playerId: schema.registrations.playerId, status: schema.registrations.status }).from(schema.registrations).where(eq(schema.registrations.tournamentId, tournament.id));
  const memberOf = new Map<string, string>();
  for (const t of data.teams) for (const m of t.members.filter((x) => x.active)) memberOf.set(m.playerId, t.id);
  const inTournament = new Set([...memberOf.keys(), ...regs.filter((r) => r.playerId && r.status !== 'REJECTED').map((r) => r.playerId!)]);
  const players: PlayerLite[] = profiles.filter((p) => !hideRosters && inTournament.has(p.id)).map((p) => {
    const team = data.teams.find((t) => t.id === memberOf.get(p.id));
    return { id: p.id, nickname: p.nickname, fullName: p.fullName, avatarUrl: p.avatarUrl, teamId: team?.id ?? null, teamName: team?.name ?? null, teamTag: team?.tag ?? null, freeAgent: p.freeAgent, userId: p.userId };
  });
  const playerById = new Map(players.map((p) => [p.id, p]));
  const teamById = new Map(teams.map((t) => [t.id, t]));
  return { tournament, settings, data, rows, aggs, awards, forms, standings, power, teams, players, playerById, teamById, hideRosters };
});
export type League = NonNullable<Awaited<ReturnType<typeof league>>>;

export function matchCard(L: League, m: MatchFull) {
  const mk = marketsFor(L.data, L.forms, m, L.settings);
  return {
    id: m.id, status: m.status, round: m.round, slot: m.slot, label: m.label, stageType: m.stage?.type, bo: m.bo, scheduledAt: m.scheduledAt, completedAt: m.completedAt,
    teamA: m.teamAId ? L.teamById.get(m.teamAId) ?? null : null, teamB: m.teamBId ? L.teamById.get(m.teamBId) ?? null : null,
    mapsA: m.mapsA, mapsB: m.mapsB, winnerId: m.winnerId, isFinal: m.isFinal, isThirdPlace: m.isThirdPlace, isForfeit: m.isForfeit,
    maps: m.maps.map((x) => ({ order: x.order, name: x.mapName, scoreA: x.scoreA, scoreB: x.scoreB, source: x.source })),
    mvp: m.mvpPlayerId ? L.playerById.get(m.mvpPlayerId) ?? null : null,
    odds: mk ? { a: mk.winner[0].odds, b: mk.winner[1].odds, probA: mk.probA, open: mk.open } : null,
    nextMatchId: m.nextMatchId, nextSlot: m.nextSlot,
  };
}
export type MatchCard = ReturnType<typeof matchCard>;

export function sortedMatches(L: League) {
  return [...L.data.matches].sort((a, b) => {
    const ta = (a.scheduledAt ?? a.completedAt ?? a.createdAt).getTime(), tb = (b.scheduledAt ?? b.completedAt ?? b.createdAt).getTime();
    return ta - tb || a.round - b.round || a.slot - b.slot;
  });
}

// "Match of the day": a live match, otherwise the closest upcoming match with the most even odds.
export function featuredMatch(L: League) {
  const live = L.data.matches.find((m) => m.status === 'LIVE');
  if (live) return matchCard(L, live);
  const upcoming = L.data.matches.filter((m) => (m.status === 'UPCOMING' || m.status === 'POSTPONED') && m.teamAId && m.teamBId);
  if (!upcoming.length) return null;
  const day = (m: MatchFull) => (m.scheduledAt ? kyivDate(m.scheduledAt) : '9999');
  const first = upcoming.map(day).sort()[0];
  const sameDay = upcoming.filter((m) => day(m) === first);
  const scored = sameDay.map((m) => ({ m, d: Math.abs((marketsFor(L.data, L.forms, m, L.settings)?.probA ?? 0.5) - 0.5) - (m.isFinal ? 1 : 0) - m.bo * 0.01 }));
  scored.sort((a, b) => a.d - b.d);
  return matchCard(L, scored[0].m);
}

// Best player by rating on the most recent matchday.
export function playerOfTheDay(L: League) {
  const withDate = L.rows.filter((r) => r.playedAt);
  if (!withDate.length) return null;
  const last = withDate.map((r) => kyivDate(r.playedAt!)).sort().at(-1)!;
  const day = aggregatePlayers(withDate.filter((r) => kyivDate(r.playedAt!) === last));
  const best = day[0];
  return best ? { player: L.playerById.get(best.playerId) ?? null, agg: best, date: last } : null;
}

export function countdownTarget(L: League) {
  const now = Date.now();
  const firstScheduled = L.data.matches.filter((m) => m.scheduledAt).map((m) => m.scheduledAt!.getTime()).sort((a, b) => a - b)[0];
  const candidates: { key: 'firstMatch' | 'playoffs' | 'final'; at: number | null }[] = [
    { key: 'firstMatch', at: L.tournament.startAt?.getTime() ?? firstScheduled ?? null },
    { key: 'playoffs', at: L.tournament.playoffsAt?.getTime() ?? null },
    { key: 'final', at: L.tournament.finalAt?.getTime() ?? L.data.matches.find((m) => m.isFinal)?.scheduledAt?.getTime() ?? null },
  ];
  const next = candidates.find((c) => c.at && c.at > now);
  return { next: next ? { key: next.key, at: new Date(next.at!) } : null, all: candidates.map((c) => ({ key: c.key, at: c.at ? new Date(c.at) : null })) };
}

export async function homeView() {
  const L = await league();
  if (!L) return null;
  const [{ circ }] = await db.select({ circ: sql<number>`coalesce(sum(balance),0)::int` }).from(schema.wallets);
  const [{ openPreds }] = await db.select({ openPreds: sql<number>`count(*)::int` }).from(schema.predictions).where(eq(schema.predictions.status, 'OPEN'));
  // While rosters are hidden, the feed would reveal who registered, so visitors see it empty.
  const activity = L.settings.features.activityFeed && !L.hideRosters ? await db.select().from(schema.activityEvents).orderBy(desc(schema.activityEvents.createdAt)).limit(10) : [];
  const christmas = await db.select().from(schema.rewards).where(and(eq(schema.rewards.active, true), eq(schema.rewards.christmasExclusive, true))).orderBy(schema.rewards.sortOrder).limit(3);
  const mvpAward = L.awards.find((a) => a.key === 'mvp');
  const mvp = mvpAward?.available ? { player: L.playerById.get(mvpAward.ranking[0].playerId) ?? null, agg: L.aggs.find((a) => a.playerId === mvpAward.ranking[0].playerId)! } : null;
  return {
    L, circulation: circ, openPredictions: openPreds, activity, christmas, mvp,
    counters: {
      players: L.players.length, teams: L.teams.filter((t) => t.status === 'APPROVED').length,
      matches: L.data.matches.filter((m) => m.result).length, kills: L.rows.reduce((s, r) => s + r.kills, 0),
    },
    featured: featuredMatch(L), countdown: countdownTarget(L), playerOfDay: playerOfTheDay(L),
    leaders: L.aggs.filter((a) => a.maps > 0).slice(0, 5).map((a) => ({ agg: a, player: L.playerById.get(a.playerId) ?? null })),
  };
}

export function bracketMatches(L: League) {
  const stage = L.data.stages.find((s) => s.type === 'PLAYOFF');
  if (!stage) return [];
  return L.data.matches.filter((m) => m.stageId === stage.id).map((m) => matchCard(L, m));
}

export function teamRecord(L: League, teamId: string) {
  const done = L.data.matches.filter((m) => m.result && (m.teamAId === teamId || m.teamBId === teamId));
  return { wins: done.filter((m) => m.result!.winnerId === teamId).length, losses: done.filter((m) => m.result!.winnerId !== teamId).length, matches: done };
}

export function teamAvgRating(L: League, teamId: string) {
  const ids = L.players.filter((p) => p.teamId === teamId).map((p) => p.id);
  const ps = L.aggs.filter((a) => ids.includes(a.playerId));
  const r = ps.reduce((s, p) => s + p.rounds, 0);
  return r ? ps.reduce((s, p) => s + p.rating * p.rounds, 0) / r : null;
}

export async function playerExtras(playerId: string) {
  const [xp] = await db.select().from(schema.playerXp).where(eq(schema.playerXp.playerId, playerId));
  const unlocked = await db.select({ a: schema.achievements, at: schema.playerAchievements.unlockedAt }).from(schema.playerAchievements)
    .innerJoin(schema.achievements, eq(schema.achievements.id, schema.playerAchievements.achievementId)).where(eq(schema.playerAchievements.playerId, playerId));
  const [p] = await db.select({ p: schema.playerProfiles, steam: schema.steamAccounts }).from(schema.playerProfiles)
    .leftJoin(schema.steamAccounts, eq(schema.steamAccounts.id, schema.playerProfiles.steamAccountId)).where(eq(schema.playerProfiles.id, playerId));
  const [rank] = await db.select().from(schema.playerRankings).where(eq(schema.playerRankings.playerId, playerId));
  const level = xp?.level ?? 1;
  return {
    profile: p?.p ?? null, steam: p?.steam ?? null, xp: xp?.xp ?? 0, level, nextLevelXp: xpForLevel(level + 1), levelXp: xpForLevel(level),
    unlocked: unlocked.map((u) => ({ key: u.a.key, at: u.at })), rank: rank?.position ?? null,
  };
}

export const achievementCatalogue = ACHIEVEMENTS;

export async function userEconomy(userId: string) {
  const [wallet] = await db.select().from(schema.wallets).where(eq(schema.wallets.userId, userId));
  const txs = wallet ? await db.select().from(schema.transactions).where(eq(schema.transactions.walletId, wallet.id)).orderBy(desc(schema.transactions.createdAt)).limit(100) : [];
  const preds = await db.select().from(schema.predictions).where(eq(schema.predictions.userId, userId)).orderBy(desc(schema.predictions.createdAt)).limit(100);
  const settled = preds.filter((p) => p.status === 'WON' || p.status === 'LOST');
  const redemptions = await db.select({ r: schema.rewardRedemptions, reward: schema.rewards }).from(schema.rewardRedemptions)
    .innerJoin(schema.rewards, eq(schema.rewards.id, schema.rewardRedemptions.rewardId)).where(eq(schema.rewardRedemptions.userId, userId)).orderBy(desc(schema.rewardRedemptions.createdAt));
  return {
    wallet, txs, preds, redemptions,
    accuracy: settled.length ? Math.round((settled.filter((p) => p.status === 'WON').length / settled.length) * 100) : null,
    correct: settled.filter((p) => p.status === 'WON').length,
  };
}

export async function openMarkets(L: League) {
  const matches = L.data.matches.filter((m) => m.teamAId && m.teamBId && !m.result && m.status !== 'CANCELLED');
  return {
    matches: matches.map((m) => ({ card: matchCard(L, m), markets: marketsFor(L.data, L.forms, m, L.settings) })).filter((x) => x.markets),
    champion: championMarket(L.data, L.forms, L.settings),
  };
}

export async function coinLeaders(limit = 50) {
  if (!(await getSettings()).publicRosters) { const v = await getCurrentUser().catch(() => null); if (!v || !v.permissions.size) return []; }
  return db.select({ userId: schema.wallets.userId, balance: schema.wallets.balance, earned: schema.wallets.totalEarned, nickname: schema.playerProfiles.nickname, playerId: schema.playerProfiles.id, avatarUrl: schema.playerProfiles.avatarUrl })
    .from(schema.wallets).innerJoin(schema.playerProfiles, eq(schema.playerProfiles.userId, schema.wallets.userId)).orderBy(desc(schema.wallets.balance)).limit(limit);
}

export async function predictionAccuracyLeaders() {
  const rows = await db.select({
    userId: schema.predictions.userId, won: sql<number>`count(*) filter (where ${schema.predictions.status} = 'WON')::int`,
    settled: sql<number>`count(*) filter (where ${schema.predictions.status} in ('WON','LOST'))::int`,
  }).from(schema.predictions).groupBy(schema.predictions.userId);
  const profiles = rows.length ? await db.select().from(schema.playerProfiles).where(inArray(schema.playerProfiles.userId, rows.map((r) => r.userId))) : [];
  return rows.filter((r) => r.settled >= 3).map((r) => ({ ...r, acc: Math.round((r.won / r.settled) * 100), player: profiles.find((p) => p.userId === r.userId) ?? null }))
    .sort((a, b) => b.acc - a.acc || b.won - a.won);
}

export function aggsForPeriod(L: League, period: 'all' | 'last' | 'week'): PlayerAgg[] {
  if (period === 'all') return L.aggs;
  const rows = L.rows.filter((r) => r.playedAt);
  if (period === 'week') return aggregatePlayers(rows.filter((r) => r.playedAt!.getTime() > Date.now() - 7 * 864e5));
  const last = rows.map((r) => kyivDate(r.playedAt!)).sort().at(-1);
  return last ? aggregatePlayers(rows.filter((r) => kyivDate(r.playedAt!) === last)) : [];
}

export async function rankingMovement(tournamentId: string) {
  const p = await db.select().from(schema.playerRankings).where(eq(schema.playerRankings.tournamentId, tournamentId));
  const t = await db.select().from(schema.teamRankings).where(eq(schema.teamRankings.tournamentId, tournamentId));
  return { players: new Map(p.map((r) => [r.playerId, r])), teams: new Map(t.map((r) => [r.teamId, r])) };
}

export async function votesSummary(tournamentId: string, userId?: string) {
  const rows = await db.select({ playerId: schema.votes.playerId, n: sql<number>`count(*)::int` }).from(schema.votes).where(eq(schema.votes.tournamentId, tournamentId)).groupBy(schema.votes.playerId);
  const mine = userId ? (await db.select().from(schema.votes).where(and(eq(schema.votes.tournamentId, tournamentId), eq(schema.votes.voterId, userId))))[0] : undefined;
  return { counts: rows.sort((a, b) => b.n - a.n), mine: mine?.playerId ?? null };
}

export async function hallOfFame() {
  const done = await db.select().from(schema.tournaments).where(eq(schema.tournaments.status, 'COMPLETED')).orderBy(desc(schema.tournaments.edition));
  const out = [];
  for (const t of done) {
    const teams = await db.select().from(schema.teams).where(eq(schema.teams.tournamentId, t.id));
    const awards = await db.select({ a: schema.playerAwards, p: schema.playerProfiles }).from(schema.playerAwards)
      .innerJoin(schema.playerProfiles, eq(schema.playerProfiles.id, schema.playerAwards.playerId)).where(and(eq(schema.playerAwards.tournamentId, t.id), eq(schema.playerAwards.rank, 1)));
    out.push({
      tournament: t, champion: teams.find((x) => x.id === t.championTeamId) ?? null, runnerUp: teams.find((x) => x.id === t.runnerUpTeamId) ?? null, third: teams.find((x) => x.id === t.thirdTeamId) ?? null,
      awards: awards.map((x) => ({ key: x.a.awardKey, value: x.a.value, player: x.p })),
    });
  }
  return out;
}

// Records over all confirmed maps of the current tournament.
export function records(L: League) {
  const stats = L.data.stats.filter((s) => s.playerId && L.data.matches.find((m) => m.id === s.matchId)?.result);
  const topKills = [...stats].sort((a, b) => b.kills - a.kills)[0];
  const topRating = [...stats].sort((a, b) => b.rating - a.rating)[0];
  const maps = L.data.matches.filter((m) => m.result).flatMap((m) => m.maps.filter((x) => x.source !== 'FORFEIT').map((x) => ({ m, x })));
  const longest = [...maps].sort((a, b) => (b.x.scoreA + b.x.scoreB) - (a.x.scoreA + a.x.scoreB))[0];
  const biggest = [...maps].sort((a, b) => Math.abs(b.x.scoreA - b.x.scoreB) - Math.abs(a.x.scoreA - a.x.scoreB))[0];
  // Most exciting: closest series, longest maps, playoff weight.
  const exciting = L.data.matches.filter((m) => m.result && !m.isForfeit).map((m) => {
    const closeness = m.maps.reduce((s, x) => s + (24 - Math.abs(x.scoreA - x.scoreB)) + (x.scoreA + x.scoreB > 24 ? 10 : 0), 0) / Math.max(1, m.maps.length);
    return { m, score: closeness + (m.mapsA && m.mapsB ? 15 : 0) + (m.isFinal ? 20 : m.stage?.type === 'PLAYOFF' ? 8 : 0) };
  }).sort((a, b) => b.score - a.score)[0];
  return {
    mostKills: topKills ? { player: L.playerById.get(topKills.playerId!) ?? null, value: topKills.kills, matchId: topKills.matchId } : null,
    bestRating: topRating ? { player: L.playerById.get(topRating.playerId!) ?? null, value: topRating.rating, matchId: topRating.matchId } : null,
    longestMap: longest ? { match: matchCard(L, longest.m), map: longest.x.mapName, score: `${longest.x.scoreA}-${longest.x.scoreB}` } : null,
    biggestWin: biggest ? { match: matchCard(L, biggest.m), map: biggest.x.mapName, score: `${biggest.x.scoreA}-${biggest.x.scoreB}` } : null,
    mostExciting: exciting ? matchCard(L, exciting.m) : null,
  };
}

export async function headerData() {
  const user = await getCurrentUser();
  const settings = await getSettings();
  let unread = 0;
  if (user) {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.notifications).where(and(eq(schema.notifications.userId, user.id), isNull(schema.notifications.readAt)));
    unread = n;
  }
  return { user, settings, unread };
}

export { ne, groupStandings };
export type { TournamentData };
