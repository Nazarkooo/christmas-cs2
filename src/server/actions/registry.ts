// Every state-changing action in one place: permission, input schema, handler.
// Admin actions are reachable only through /api/admin/<action>, player actions through /api/act/<action>.
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '@/db';
import type { Permission } from '@/lib/permissions';
import { discordSchema, telegramSchema, imageUrlSchema, nicknameSchema, soloRegistrationSchema } from '@/lib/validation';
import { audit, type Actor } from '../audit';
import type { UserContext } from '../auth/core';
import { fail } from '../errors';
import * as people from '../people';
import * as props from '../props';
import * as live from '../live';
import { placeExpress } from '../express';
import { setEntryFeePaid } from '../prizepool';
import { recordDonation } from '../donations';
import { adjustBalance, placePrediction } from '../predictions';
import * as reg from '../registration';
import { redeemReward, setRedemptionStatus, upsertReward } from '../rewards';
import { saveSettings, siteSettingsSchema } from '../settings';
import { refreshDerived } from '../stats/derived';
import * as ingest from '../stats/ingest';
import { requireCurrentTournament } from '../tournament/current';
import * as engine from '../tournament/engine';

type Ctx = { user: UserContext; actor: Actor; sessionToken?: string };
type Action<S extends z.ZodTypeAny> = { permission: Permission | null; schema: S; run: (input: z.infer<S>, ctx: Ctx) => Promise<unknown> };
const action = <S extends z.ZodTypeAny>(permission: Permission | null, s: S, run: Action<S>['run']): Action<S> => ({ permission, schema: s, run });

const id = z.string().min(1).max(64);
const reason = z.string().trim().min(1).max(500);
const optDate = z.union([z.string().datetime({ offset: true }), z.string().length(0), z.null()]).optional().transform((v) => (v ? new Date(v) : v === undefined ? undefined : null));
const intOrNull = z.number().int().min(0).nullable().optional();

const statFields = {
  kills: z.number().int().min(0).max(200), deaths: z.number().int().min(0).max(200), assists: z.number().int().min(0).max(200),
  adr: z.number().min(0).max(1000), hsPct: z.number().min(0).max(100),
  firstKills: intOrNull, firstDeaths: intOrNull, clutchesWon: intOrNull, multiKills: z.array(z.number().int().min(0)).length(5).nullable().optional(),
  awpKills: intOrNull, rifleKills: intOrNull, pistolKills: intOrNull, utilityDamage: intOrNull, pistolRoundKills: intOrNull,
};

const tournamentSettingsSchema = z.object({
  teamCount: z.number().int().min(2).max(64), teamSize: z.number().int().min(1).max(10), swissRounds: z.number().int().min(1).max(10),
  swissWinsToQualify: z.number().int().min(1).max(5), swissLossesToEliminate: z.number().int().min(1).max(5), qualificationSlots: z.number().int().min(2).max(32),
  groupBo: z.union([z.literal(1), z.literal(3), z.literal(5)]), decidingBo: z.union([z.literal(1), z.literal(3), z.literal(5)]),
  playoffBo: z.union([z.literal(1), z.literal(3), z.literal(5)]), finalBo: z.union([z.literal(1), z.literal(3), z.literal(5)]),
  thirdPlaceMatch: z.boolean(), mapPool: z.array(z.string().trim().min(2).max(30)).min(1).max(12),
}).partial();

const rewardSchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9-]{2,40}$/), nameEn: z.string().trim().min(2).max(60), nameUk: z.string().trim().min(2).max(60),
  descEn: z.string().trim().max(300), descUk: z.string().trim().max(300), price: z.number().int().min(1).max(10_000_000),
  stock: z.number().int().min(0).nullable(), imageUrl: imageUrlSchema.transform((v) => v || null), category: z.enum(['MERCH', 'PERK', 'CHRISTMAS', 'OTHER']),
  requiresApproval: z.boolean().optional().transform(() => true), christmasExclusive: z.boolean(), requiredAchievementKey: z.string().trim().max(40).nullable().transform((v) => v || null),
  minLevel: z.number().int().min(1).max(100).nullable(), maxPerUser: z.number().int().min(1).max(100).nullable(), active: z.boolean(), sortOrder: z.number().int().min(0).max(1000),
});

export const adminActions = {
  // Registrations & players
  'registration.approve': action('players.manage', z.object({ id }), ({ id: rid }, c) => reg.approveRegistration(c.actor, rid)),
  'registration.reject': action('players.manage', z.object({ id, reason }), ({ id: rid, reason: r }, c) => reg.rejectRegistration(c.actor, rid, r)),
  'player.create': action('players.manage', soloRegistrationSchema, async (input, c) => {
    // Admin-created players go through the same verification pipeline as a self-registration.
    const res = await reg.registerSolo(input).catch((e) => { throw e; });
    await db.transaction((tx) => audit(tx, c.actor, 'player.create', 'player', res.playerId, null, { nickname: input.nickname }));
    return res;
  }),
  'player.update': action('players.manage', z.object({ id, fullName: z.string().trim().min(3).max(80).optional(), nickname: nicknameSchema.optional(), discord: discordSchema.optional().or(z.literal('').transform(() => undefined)), telegram: z.literal('').transform(() => undefined).or(telegramSchema.optional()), email: z.string().email().optional(), avatarUrl: imageUrlSchema, freeAgent: z.boolean().optional() }),
    ({ id: pid, ...patch }, c) => people.updatePlayerProfile(c.actor, pid, { ...patch, avatarUrl: patch.avatarUrl === undefined ? undefined : patch.avatarUrl || null })),
  'player.fee': action('players.manage', z.object({ playerId: id, paid: z.boolean() }), ({ playerId, paid }, c) => setEntryFeePaid(c.actor, playerId, paid)),
  'donation.record': action('players.manage', z.object({ playerId: id.nullable().optional(), userId: id.nullable().optional(), amount: z.coerce.number().int().min(1).max(1_000_000), note: z.string().max(200).optional() }),
    (input, c) => recordDonation(c.actor, input)),
  'steam.recheck': action('steam.verify', z.object({ playerId: id }), ({ playerId }, c) => reg.recheckSteam(c.actor, playerId)),
  'steam.review': action('steam.verify', z.object({ playerId: id, decision: z.enum(['VERIFIED', 'REJECTED']), note: reason, hours: z.number().int().min(0).max(100000).nullable() }),
    ({ playerId, decision, note, hours }, c) => reg.manualSteamDecision(c.actor, playerId, decision, note, hours)),
  'user.status': action('players.manage', z.object({ userId: id, status: z.enum(['ACTIVE', 'SUSPENDED']), reason }), ({ userId, status, reason: r }, c) => people.setUserStatus(c.actor, userId, status, r)),
  'user.reset_link': action('players.reset_password', z.object({ userId: id }), ({ userId }, c) => people.issueResetLink(c.actor, userId)),
  'user.roles': action('roles.manage', z.object({ userId: id, roles: z.array(z.string()).max(6) }), ({ userId, roles }, c) => people.setRoles(c.actor, userId, roles)),
  'user.create_staff': action('roles.manage', z.object({ username: z.string().trim().regex(/^[a-z0-9_.]{3,24}$/), email: z.string().email(), role: z.string() }),
    ({ role, ...input }, c) => people.createStaffUser(c.actor, { ...input, roles: [role] })),

  // Teams & free agents
  'team.update': action('teams.manage', z.object({ id, name: z.string().trim().min(2).max(32).optional(), tag: z.string().trim().regex(/^[A-Za-z0-9]{2,5}$/).optional(), logoUrl: imageUrlSchema, captainId: id.optional(), status: z.enum(['APPROVED', 'DISQUALIFIED', 'PENDING']).optional(), reason: z.string().max(500).optional() }),
    ({ id: tid, reason: r, ...patch }, c) => people.updateTeam(c.actor, tid, { ...patch, logoUrl: patch.logoUrl === undefined ? undefined : patch.logoUrl || null }, r)),
  'team.roster': action('teams.manage', z.object({ teamId: id, add: z.object({ playerId: id, role: z.enum(['STARTER', 'SUBSTITUTE']) }).optional(), remove: z.object({ playerId: id, reason }).optional(),
    _pid: id.optional(), _role: z.enum(['STARTER', 'SUBSTITUTE']).optional(), _remove: id.optional(), reason: z.string().max(500).optional() }),
  ({ teamId, add, remove, _pid, _role, _remove, reason: r }, c) => people.rosterChange(c.actor, teamId, {
    add: add ?? (_pid ? { playerId: _pid, role: _role ?? 'STARTER' } : undefined),
    remove: remove ?? (_remove ? { playerId: _remove, reason: r || '' } : undefined),
  })),
  'team.create_from_pool': action('teams.manage', z.object({ name: z.string().trim().min(2).max(32), tag: z.string().trim().regex(/^[A-Za-z0-9]{2,5}$/), logoUrl: imageUrlSchema, playerIds: z.array(id).min(1).max(10), captainId: id }),
    (input, c) => reg.createTeamFromPlayers(c.actor, input)),
  'team.create_test': action('teams.manage', z.object({}), (_i, c) => reg.createTestTeam(c.actor)),
  'team.invite': action('teams.manage', z.object({ teamId: id, playerId: id }), ({ teamId, playerId }, c) => reg.invitePlayer(c.actor, teamId, playerId)),

  // Tournament
  'tournament.update': action('tournament.manage', z.object({
    id, name: z.string().trim().min(3).max(80).optional(), format: z.enum(['SWISS_PLAYOFFS', 'ROUND_ROBIN_PLAYOFFS', 'ROUND_ROBIN', 'PLAYOFFS', 'GROUPS_PLAYOFFS']).optional(),
    settings: tournamentSettingsSchema.optional(), registrationDeadline: optDate, startAt: optDate, playoffsAt: optDate, finalAt: optDate,
  }), ({ id: tid, ...patch }, c) => engine.updateTournament(c.actor, tid, patch as Parameters<typeof engine.updateTournament>[2])),
  'tournament.new_edition': action('tournament.manage', z.object({ name: z.string().trim().min(3).max(80), edition: z.number().int().min(2000).max(3000), format: z.enum(['SWISS_PLAYOFFS', 'ROUND_ROBIN_PLAYOFFS', 'ROUND_ROBIN', 'PLAYOFFS', 'GROUPS_PLAYOFFS']) }),
    async (input, c) => {
      const cur = await requireCurrentTournament();
      return engine.createTournament(c.actor, { ...input, settings: cur.settings, registrationDeadline: null, startAt: null, playoffsAt: null, finalAt: null });
    }),
  'tournament.seeds': action('tournament.manage', z.object({ teamIds: z.array(id).min(2) }), ({ teamIds }, c) => engine.setSeeds(c.actor, teamIds)),
  'groups.draw': action('tournament.manage', z.object({}), (_i, c) => engine.drawGroups(c.actor)),
  'prop.resolve': action('matches.results', z.object({ propId: id, result: z.enum(['YES', 'NO', 'VOID']) }), ({ propId, result }, c) => props.resolveProp(c.actor, propId, result)),
  'prop.save': action('matches.results', z.object({ id: id.nullable().optional(), matchId: id, titleEn: z.string().trim().min(3).max(120), titleUk: z.string().trim().min(3).max(120), oddsYes: z.coerce.number().min(1.01).max(50), oddsNo: z.coerce.number().min(1.01).max(50) }),
    (input, c) => props.saveProp(c.actor, input)),
  'tournament.start': action('tournament.manage', z.object({}), (_i, c) => engine.startTournament(c.actor)),
  'swiss.confirm': action('tournament.manage', z.object({ round: z.number().int().min(1), override: z.boolean().default(false), pairings: z.array(z.object({ teamA: id, teamB: id, bo: z.number().int(), scheduledAt: optDate })).min(1) }),
    async ({ round, pairings, override }, c) => engine.confirmSwissRound(c.actor, (await requireCurrentTournament()).id, round, pairings.map((p) => ({ ...p, scheduledAt: p.scheduledAt ?? null })), override)),
  'playoffs.generate': action('tournament.manage', z.object({}), async (_i, c) => engine.generatePlayoffs(c.actor, (await requireCurrentTournament()).id)),

  // Matches
  'match.update': action('tournament.manage', z.object({ id, scheduledAt: optDate, status: z.enum(['UPCOMING', 'LIVE', 'POSTPONED']).optional(), lobbyUrl: z.string().url().startsWith('https://').nullable().optional().or(z.literal('').transform(() => null)), notes: z.string().max(500).nullable().optional(), bo: z.number().int().optional(), predictionsOpen: z.boolean().optional(), teamAId: id.nullable().optional(), teamBId: id.nullable().optional(), reason: z.string().max(500).optional() }),
    ({ id: mid, reason: r, ...patch }, c) => engine.updateMatch(c.actor, mid, patch as engine.MatchPatch, r)),
  'match.import_fastcup': action('matches.results', z.object({ matchId: id, url: z.string().url(), html: z.string().max(5_000_000).optional(), swap: z.boolean().optional() }),
    ({ matchId, ...input }, c) => ingest.importFastcupMap(c.actor, matchId, input)),
  'match.manual_map': action('matches.results', z.object({ matchId: id, mapName: z.string().trim().min(2).max(30), scoreA: z.number().int().min(0).max(60), scoreB: z.number().int().min(0).max(60),
    stats: z.array(z.object({ playerId: id.nullable(), side: z.enum(['A', 'B']), nick: z.string().trim().min(1).max(40), ...statFields })).max(14),
    knifeKills: z.number().int().min(0).max(50).nullable().optional(), zeusKills: z.number().int().min(0).max(50).nullable().optional(), fireKills: z.number().int().min(0).max(80).nullable().optional() }),
  ({ matchId, ...input }, c) => ingest.addManualMap(c.actor, matchId, input as Parameters<typeof ingest.addManualMap>[2])),
  'match.live': action('matches.results', z.object({ id, url: z.string().trim().max(300).nullable().optional().or(z.literal('').transform(() => null)), paused: z.boolean().optional() }),
    async (i, c) => { await live.configureLive(c.actor, i.id, { url: i.url, paused: i.paused }); return { ok: true }; }),
  'match.live_score': action('matches.results', z.object({ id, mapIndex: z.number().int().min(0).max(4), a: z.number().int().min(0).max(60), b: z.number().int().min(0).max(60), finished: z.boolean().default(false) }),
    async (i, c) => { await live.setLiveScore(c.actor, i.id, i); return { ok: true }; }),
  'match.map_events': action('matches.results', z.object({ mapId: id, knifeKills: z.number().int().min(0).max(50).nullable(), zeusKills: z.number().int().min(0).max(50).nullable() }),
    ({ mapId, ...ev }, c) => props.setMapEvents(c.actor, mapId, ev)),
  'match.delete_map': action('matches.results', z.object({ mapId: id, reason }), ({ mapId, reason: r }, c) => ingest.deleteMap(c.actor, mapId, r)),
  'match.swap_map': action('matches.results', z.object({ mapId: id }), ({ mapId }, c) => ingest.swapMapSides(c.actor, mapId)),
  'match.forfeit': action('matches.results', z.object({ matchId: id, winnerId: id, reason }), ({ matchId, winnerId, reason: r }, c) => engine.setForfeit(c.actor, matchId, winnerId, r)),
  'match.confirm': action('matches.results', z.object({ matchId: id }), ({ matchId }, c) => engine.confirmResult(c.actor, matchId)),
  'match.reopen': action('matches.results', z.object({ matchId: id, reason }), ({ matchId, reason: r }, c) => engine.reopenResult(c.actor, matchId, r)),
  'match.cancel': action('tournament.manage', z.object({ matchId: id, reason }), ({ matchId, reason: r }, c) => engine.cancelMatch(c.actor, matchId, r)),
  'match.approve_mvp': action('stats.manage', z.object({ matchId: id, playerId: id }), ({ matchId, playerId }, c) => engine.approveMvp(c.actor, matchId, playerId)),
  'stats.correct': action('stats.manage', z.object({ statId: id, reason, patch: z.object({ playerId: id.nullable().optional(), isSubstitute: z.boolean().optional(), ...Object.fromEntries(Object.entries(statFields).map(([k, v]) => [k, (v as z.ZodTypeAny).optional()])) }) }),
    ({ statId, reason: r, patch }, c) => ingest.correctStat(c.actor, statId, patch as ingest.StatPatch, r)),
  'stats.recompute': action('stats.manage', z.object({}), async () => { await refreshDerived((await requireCurrentTournament()).id); }),

  // Economy & rewards
  'economy.adjust': action('economy.adjust', z.object({ userId: id, amount: z.number().int(), reason, category: z.enum(['ADMIN_ADJUSTMENT', 'CHALLENGE_REWARD']).default('ADMIN_ADJUSTMENT') }),
    ({ userId, amount, reason: r, category }, c) => adjustBalance(c.actor, userId, amount, r, category)),
  'economy.settings': action('economy.configure', siteSettingsSchema.pick({ startingBalance: true, minStake: true, maxStake: true, oddsMargin: true, predictionsPaused: true, oddsWeights: true }).partial(),
    async (patch, c) => db.transaction(async (tx) => { const r = await saveSettings(tx, patch); await audit(tx, c.actor, 'economy.settings', 'settings', 'site', pick(r.before, patch), pick(r.after, patch)); })),
  'reward.save': action('rewards.manage', rewardSchema.extend({ id: id.nullable() }), ({ id: rid, ...reward }, c) => upsertReward(c.actor, rid, reward as Parameters<typeof upsertReward>[2])),
  'redemption.status': action('rewards.fulfil', z.object({ id, status: z.enum(['APPROVED', 'REJECTED', 'PROCESSING', 'DELIVERED']), note: z.string().max(500).optional() }),
    ({ id: rid, status, note }, c) => setRedemptionStatus(c.actor, rid, status, note)),

  // Settings & comms
  'settings.save': action('settings.manage', siteSettingsSchema.omit({ startingBalance: true, minStake: true, maxStake: true, oddsMargin: true, predictionsPaused: true, oddsWeights: true }).partial(),
    async (patch, c) => db.transaction(async (tx) => { const r = await saveSettings(tx, patch); await audit(tx, c.actor, 'settings.update', 'settings', 'site', pick(r.before, patch), pick(r.after, patch)); })),
  'notifications.broadcast': action('settings.manage', z.object({ title: z.string().trim().min(2).max(120), body: z.string().trim().max(500), link: z.string().max(200).optional() }),
    ({ title, body, link }, c) => people.broadcast(c.actor, title, body, link)),
};

function pick<T extends object>(obj: T, keys: object) {
  return Object.fromEntries(Object.keys(keys).map((k) => [k, (obj as Record<string, unknown>)[k]]));
}

async function myPlayer(userId: string) {
  const [p] = await db.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.userId, userId));
  if (!p) fail(403, 'forbidden');
  return p;
}

export const playerActions = {
  'express.place': action(null, z.object({ stake: z.number().int().positive(), legs: z.array(z.object({ matchId: id, market: z.enum(['MATCH_WINNER', 'EXACT_SCORE', 'MAP_WINNER', 'PROP']), mapOrder: z.number().int().min(0).max(5).optional(), propId: id.nullable().optional(), selection: z.string().min(1).max(80), expectedOdds: z.number().optional(), title: z.string().min(1).max(200), pick: z.string().min(1).max(100) })).min(2).max(6) }),
    async (input, c) => {
      const [w] = await db.select().from(schema.wallets).where(eq(schema.wallets.userId, c.user.id));
      if (!w) fail(403, 'wallet_not_found');
      return placeExpress(c.user.id, (await requireCurrentTournament()).id, input);
    }),
  'prediction.place': action(null, z.object({ matchId: id.nullable().optional(), market: z.enum(['MATCH_WINNER', 'EXACT_SCORE', 'MAP_WINNER', 'CHAMPION', 'PROP']), mapOrder: z.number().int().min(0).max(5).optional(), propId: id.nullable().optional(), selection: z.string().min(1).max(64), stake: z.number().int(), expectedOdds: z.number().optional() }),
    async (input, c) => {
      const [w] = await db.select().from(schema.wallets).where(eq(schema.wallets.userId, c.user.id));
      if (!w) fail(403, 'wallet_not_found');
      return placePrediction(c.user.id, (await requireCurrentTournament()).id, input);
    }),
  'reward.redeem': action(null, z.object({ rewardId: id }), ({ rewardId }, c) => redeemReward(c.user.id, rewardId)),
  'notifications.read': action(null, z.object({ ids: z.array(id).max(200).optional() }), ({ ids }, c) => people.markNotificationsRead(c.user.id, ids)),
  'invite.respond': action(null, z.object({ inviteId: id, accept: z.boolean() }), async ({ inviteId, accept }, c) => reg.respondInvite(c.actor, inviteId, (await myPlayer(c.user.id)).id, accept)),
  'captain.invite': action(null, z.object({ teamId: id, playerId: id }), async ({ teamId, playerId }, c) => reg.invitePlayer(c.actor, teamId, playerId, (await myPlayer(c.user.id)).id)),
  'vote.cast': action(null, z.object({ playerId: id }), ({ playerId }, c) => people.castVote(c.user.id, playerId)),
  'profile.avatar': action(null, z.object({ avatarUrl: imageUrlSchema }), async ({ avatarUrl }, c) => {
    const p = await myPlayer(c.user.id);
    await db.update(schema.playerProfiles).set({ avatarUrl: avatarUrl || null }).where(eq(schema.playerProfiles.id, p.id));
  }),
  'password.change': action(null, z.object({ current: z.string().max(128).nullable(), next: z.string().min(1).max(128) }),
    ({ current, next }, c) => people.changePassword(c.user.id, current, next, { keepSessionToken: c.sessionToken })),
};

export type AdminActionName = keyof typeof adminActions;
export type PlayerActionName = keyof typeof playerActions;
