// Recomputes everything derived from confirmed results: awards, rankings, achievements, XP.
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import { activity, notify } from '../notify';
import { getSettings } from '../settings';
import { loadTournamentData, mapRowsFor, type TournamentData } from '../tournament/data';
import { ACHIEVEMENTS, baseMetrics, xpFrom, type Metrics } from './achievements';
import { aggregatePlayers, computeAwards, levelForXp, type PlayerAgg } from './calc';

const kyivDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', month: '2-digit', day: '2-digit' }).format(d);

export function powerRankings(data: TournamentData, aggs: PlayerAgg[]) {
  const teams = data.teams.filter((t) => t.status === 'APPROVED');
  const done = data.matches.filter((m) => m.result);
  const winRate = (id: string) => {
    const ms = done.filter((m) => m.teamAId === id || m.teamBId === id);
    return { n: ms.length, w: ms.filter((m) => m.result!.winnerId === id).length };
  };
  return teams.map((t) => {
    const ms = done.filter((m) => m.teamAId === t.id || m.teamBId === t.id).sort((a, b) => (a.completedAt?.getTime() ?? 0) - (b.completedAt?.getTime() ?? 0));
    const { n, w } = winRate(t.id);
    const wr = (w + 1) / (n + 2);
    const recent = ms.slice(-3).map((m) => m.result!.winnerId === t.id);
    const form = recent.length ? recent.reduce((s, x, i) => s + (x ? i + 1 : 0), 0) / recent.reduce((s, _, i) => s + i + 1, 0) : 0.5;
    const opps = ms.map((m) => (m.teamAId === t.id ? m.teamBId : m.teamAId)!);
    const sos = opps.length ? opps.reduce((s, o) => { const r = winRate(o); return s + (r.w + 1) / (r.n + 2); }, 0) / opps.length : 0.5;
    const ids = t.members.filter((m) => m.active).map((m) => m.playerId);
    const ps = aggs.filter((a) => ids.includes(a.playerId));
    const rounds = ps.reduce((s, p) => s + p.rounds, 0);
    const rating = rounds ? ps.reduce((s, p) => s + p.rating * p.rounds, 0) / rounds : 1;
    const score = 45 * wr + 20 * form + 20 * sos + 15 * Math.max(0, Math.min(1.5, rating)) / 1.5;
    return { teamId: t.id, score: Math.round(score * 10) / 10, played: n, wins: w, recent, seed: t.seed ?? 99 };
  }).sort((a, b) => b.score - a.score || a.seed - b.seed);
}

export async function computeMetrics(data: TournamentData, aggs: PlayerAgg[]) {
  const rows = mapRowsFor(data);
  const players = data.teams.flatMap((t) => t.members.map((m) => m.player));
  const userIds = players.map((p) => p.userId).filter(Boolean) as string[];
  const preds = userIds.length ? await db.select({ userId: schema.predictions.userId, market: schema.predictions.market, status: schema.predictions.status })
    .from(schema.predictions).where(and(inArray(schema.predictions.userId, userIds), eq(schema.predictions.status, 'WON'))) : [];
  const wallets = userIds.length ? await db.select().from(schema.wallets).where(inArray(schema.wallets.userId, userIds)) : [];
  const out = new Map<string, Metrics>();
  for (const p of players) {
    const a = aggs.find((x) => x.playerId === p.id);
    const m = baseMetrics(a);
    m.mvps = data.matches.filter((x) => x.result && x.mvpPlayerId === p.id).length;
    const mine = rows.filter((r) => r.playerId === p.id);
    const matchesPlayed = new Set(mine.map((r) => r.matchId));
    for (const match of data.matches.filter((x) => x.result && matchesPlayed.has(x.id))) {
      const myTeam = mine.find((r) => r.matchId === match.id)!.teamId;
      if (match.result!.winnerId !== myTeam || match.preMatchProbA == null) continue;
      const myProb = myTeam === match.teamAId ? match.preMatchProbA : 1 - match.preMatchProbA;
      if (myProb <= 0.35) m.underdogWins++;
      if (match.isFinal) m.finalWins++;
    }
    for (const match of data.matches.filter((x) => x.isFinal && x.result && x.result.winnerId)) {
      if (t_isMember(data, match.result!.winnerId, p.id) && !matchesPlayed.has(match.id)) m.finalWins++;
    }
    m.christmasAces = mine.filter((r) => r.multiKills && r.multiKills[0] > 0 && r.playedAt && ['12-24', '12-25', '12-26'].includes(kyivDay(r.playedAt))).length;
    if (p.userId) {
      const won = preds.filter((x) => x.userId === p.userId);
      m.correctPredictions = won.length;
      m.exactScoreWins = won.filter((x) => x.market === 'EXACT_SCORE').length;
      m.balance = wallets.find((w) => w.userId === p.userId)?.balance ?? 0;
    }
    out.set(p.id, m);
  }
  return out;
}

const t_isMember = (data: TournamentData, teamId: string, playerId: string) =>
  !!data.teams.find((t) => t.id === teamId)?.members.some((m) => m.active && m.playerId === playerId);

export async function refreshDerived(tournamentId: string) {
  const data = await loadTournamentData(tournamentId);
  const s = await getSettings();
  const aggs = aggregatePlayers(mapRowsFor(data));
  const awards = computeAwards(aggs, s.awards);
  const metrics = await computeMetrics(data, aggs);
  const power = powerRankings(data, aggs);
  const defs = await db.select().from(schema.achievements).where(eq(schema.achievements.active, true));
  await db.transaction(async (tx) => {
    await tx.delete(schema.playerAwards).where(eq(schema.playerAwards.tournamentId, tournamentId));
    for (const a of awards.filter((x) => x.available)) {
      for (const [i, r] of a.ranking.entries()) await tx.insert(schema.playerAwards).values({ tournamentId, awardKey: a.key, playerId: r.playerId, rank: i + 1, value: r.value });
    }
    // Rankings keep the previous position whenever the position changes, so movement arrows stay meaningful.
    const prevP = new Map((await tx.select().from(schema.playerRankings).where(eq(schema.playerRankings.tournamentId, tournamentId))).map((r) => [r.playerId, r]));
    const ranked = aggs.filter((a) => a.maps > 0);
    for (const [i, a] of ranked.entries()) {
      const old = prevP.get(a.playerId);
      const previous = old ? (old.position !== i + 1 ? old.position : old.previousPosition) : null;
      await tx.insert(schema.playerRankings).values({ tournamentId, playerId: a.playerId, position: i + 1, previousPosition: previous, score: a.rating })
        .onConflictDoUpdate({ target: [schema.playerRankings.tournamentId, schema.playerRankings.playerId], set: { position: i + 1, previousPosition: previous, score: a.rating, computedAt: new Date() } });
    }
    const prevT = new Map((await tx.select().from(schema.teamRankings).where(eq(schema.teamRankings.tournamentId, tournamentId))).map((r) => [r.teamId, r]));
    for (const [i, t] of power.entries()) {
      const old = prevT.get(t.teamId);
      const previous = old ? (old.position !== i + 1 ? old.position : old.previousPosition) : null;
      await tx.insert(schema.teamRankings).values({ tournamentId, teamId: t.teamId, position: i + 1, previousPosition: previous, score: t.score })
        .onConflictDoUpdate({ target: [schema.teamRankings.tournamentId, schema.teamRankings.teamId], set: { position: i + 1, previousPosition: previous, score: t.score, computedAt: new Date() } });
    }
    // Achievements + XP.
    for (const [playerId, m] of metrics) {
      const unlocked = new Set((await tx.select({ id: schema.playerAchievements.achievementId }).from(schema.playerAchievements).where(eq(schema.playerAchievements.playerId, playerId))).map((x) => x.id));
      const [player] = await tx.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.id, playerId));
      for (const d of defs) {
        if (unlocked.has(d.id) || m[d.metric as keyof Metrics] < d.threshold) continue;
        const ins = await tx.insert(schema.playerAchievements).values({ playerId, achievementId: d.id }).onConflictDoNothing().returning();
        if (!ins.length) continue;
        unlocked.add(d.id);
        await tx.insert(schema.xpEvents).values({ playerId, amount: d.xp, reason: `Achievement: ${d.nameEn}`, sourceKey: `ach:${d.key}:${playerId}` }).onConflictDoNothing();
        await notify(tx, player.userId, 'achievement', `Achievement unlocked: ${d.nameEn}`, d.descEn, `/players/${playerId}#achievements`);
        await activity(tx, 'achievement', `${player.nickname} unlocked ${d.nameEn}`, `${player.nickname} отримав досягнення «${d.nameUk}»`, `/players/${playerId}`, tournamentId);
      }
      const achXp = defs.filter((d) => unlocked.has(d.id)).reduce((sum, d) => sum + d.xp, 0);
      const xp = xpFrom(aggs.find((a) => a.playerId === playerId), m, achXp);
      await tx.insert(schema.playerXp).values({ playerId, xp, level: levelForXp(xp) })
        .onConflictDoUpdate({ target: schema.playerXp.playerId, set: { xp, level: levelForXp(xp), updatedAt: new Date() } });
    }
  });
  return { aggs, awards, power };
}

// Achievements also depend on predictions and balances, which change outside match confirmation.
export async function refreshForUser(userId: string) {
  const [p] = await db.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.userId, userId));
  if (!p) return;
  const [t] = await db.select().from(schema.tournaments).where(eq(schema.tournaments.isCurrent, true));
  if (t) await refreshDerived(t.id);
}

