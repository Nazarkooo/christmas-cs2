// Registrations (solo + team), Steam verification, approvals, account generation, free agents and invites.
import { and, eq, inArray, ne, or, sql } from 'drizzle-orm';
import { db, schema, type Executor, type Tx } from '@/db';
import crypto from 'node:crypto';
import { isPlaceholderEmail, NO_EMAIL_DOMAIN, type SoloRegistration, type TeamRegistration } from '@/lib/validation';
import { audit, type Actor } from './audit';
import { issueAuthToken } from './auth/core';
import { fail } from './errors';
import { appUrl, mailConfigured, sendMail } from './mailer';
import { activity, notify } from './notify';
import { getSettings } from './settings';
import { canonicalProfileUrl, checkSteamProfile, parseSteamUrl, recordSteamCheck, type SteamCheck } from './steam';
import { requireCurrentTournament } from './tournament/current';
import { ensureWallet } from './wallet';
import { syncDonationCoins } from './donations';

const corporateDomains = () => (process.env.CORPORATE_EMAIL_DOMAINS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

const placeholderEmail = () => `player-${crypto.randomUUID().slice(0, 12)}@${NO_EMAIL_DOMAIN}`;

function checkCorporateEmail(email: string) {
  if (isPlaceholderEmail(email)) return;
  const domains = corporateDomains();
  if (domains.length && !domains.includes(email.split('@')[1]?.toLowerCase())) fail(400, 'email_not_corporate', { domains: domains.join(', ') });
}

async function assertRegistrationOpen() {
  const [s, t] = await Promise.all([getSettings(), requireCurrentTournament()]);
  if (!s.registrationOpen || t.status === 'COMPLETED' || (t.registrationDeadline && t.registrationDeadline < new Date())) fail(400, 'registration_closed');
  return { settings: s, tournament: t };
}

// Duplicate detection across Steam ID, canonical profile URL, e-mail and nickname.
async function findSteamOwner(ex: Executor, steamId64: string | null, url: string) {
  const conds = [eq(sql`lower(${schema.steamAccounts.profileUrl})`, url.toLowerCase())];
  if (steamId64) conds.push(eq(schema.steamAccounts.steamId64, steamId64));
  const [acc] = await ex.select().from(schema.steamAccounts).where(or(...conds));
  if (!acc) return null;
  const [player] = await ex.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.steamAccountId, acc.id));
  return { acc, player: player || null };
}

async function activeTeamOf(ex: Executor, playerId: string) {
  const [m] = await ex.select({ teamId: schema.teamMembers.teamId, status: schema.teams.status }).from(schema.teamMembers)
    .innerJoin(schema.teams, eq(schema.teams.id, schema.teamMembers.teamId))
    .where(and(eq(schema.teamMembers.playerId, playerId), eq(schema.teamMembers.active, true)));
  return m || null;
}

type PlayerInput = { fullName: string; email: string; nickname: string; steamUrl: string; avatarUrl?: string | null; discord?: string | null; telegram?: string | null };
const withEmail = <T extends { email?: string }>(p: T) => ({ ...p, email: p.email ? p.email : placeholderEmail() });

// Resolve or create a player profile + Steam account for a registrant. Runs inside the registration transaction.
async function upsertPlayer(tx: Tx, p: PlayerInput, check: SteamCheck, opts: { freeAgent: boolean; forTeam: boolean }) {
  const parsed = parseSteamUrl(p.steamUrl)!;
  const url = check.steamId64 ? `https://steamcommunity.com/profiles/${check.steamId64}` : canonicalProfileUrl(parsed);
  const owner = await findSteamOwner(tx, check.steamId64, url) || await findSteamOwner(tx, null, canonicalProfileUrl(parsed));
  const realEmail = !isPlaceholderEmail(p.email);
  const [byEmail] = realEmail ? await tx.select().from(schema.playerProfiles).where(eq(sql`lower(${schema.playerProfiles.email})`, p.email.toLowerCase())) : [];
  const [byNick] = await tx.select().from(schema.playerProfiles).where(eq(sql`lower(${schema.playerProfiles.nickname})`, p.nickname.toLowerCase()));

  if (owner?.player) {
    // Same person registering again (e.g. a free agent now joining a team): only allowed when e-mail matches.
    if (realEmail && !isPlaceholderEmail(owner.player.email) && owner.player.email.toLowerCase() !== p.email.toLowerCase()) fail(409, 'steam_already_registered', { nick: p.nickname });
    if (!opts.forTeam) fail(409, 'already_registered', { nick: p.nickname });
    if (await activeTeamOf(tx, owner.player.id)) fail(409, 'already_in_team', { nick: p.nickname });
    if (p.discord && p.discord !== owner.player.discord) await tx.update(schema.playerProfiles).set({ discord: p.discord }).where(eq(schema.playerProfiles.id, owner.player.id));
    if (p.telegram && p.telegram !== owner.player.telegram) await tx.update(schema.playerProfiles).set({ telegram: p.telegram }).where(eq(schema.playerProfiles.id, owner.player.id));
    return owner.player;
  }
  if (owner && !owner.player) fail(409, 'steam_already_registered', { nick: p.nickname });
  if (byEmail) fail(409, 'email_already_registered', { email: p.email });
  if (byNick) fail(409, 'nickname_taken', { nick: p.nickname });

  const [acc] = await tx.insert(schema.steamAccounts).values({ profileUrl: url, steamId64: check.steamId64 }).returning();
  await recordSteamCheck(tx, acc.id, check, 'AUTO');
  const [player] = await tx.insert(schema.playerProfiles).values({
    fullName: p.fullName, email: p.email.toLowerCase(), nickname: p.nickname, avatarUrl: p.avatarUrl || check.avatarUrl || null,
    steamAccountId: acc.id, freeAgent: opts.freeAgent, discord: p.discord ?? null, telegram: p.telegram ?? null,
  }).returning();
  return player;
}

function precheckSteamUrl(url: string, nick: string) {
  if (!parseSteamUrl(url)) fail(400, 'steam_url_invalid', { nick });
}

export async function registerSolo(raw: SoloRegistration) {
  const input = withEmail(raw);
  const { settings, tournament } = await assertRegistrationOpen();
  checkCorporateEmail(input.email);
  precheckSteamUrl(input.steamUrl, input.nickname);
  const check = await checkSteamProfile(input.steamUrl, settings.minSteamHours);
  if (check.status === 'REJECTED' && !check.steamId64 && check.message === 'Invalid Steam profile URL') fail(400, 'steam_url_invalid', { nick: input.nickname });
  const result = await db.transaction(async (tx) => {
    const player = await upsertPlayer(tx, input, check, { freeAgent: input.joinFreeAgents && settings.features.freeAgents, forTeam: false });
    const [reg] = await tx.insert(schema.registrations).values({
      tournamentId: tournament.id, type: 'SOLO', playerId: player.id, contactEmail: input.email.toLowerCase(),
    }).returning();
    await activity(tx, 'registration', `${player.nickname} registered for the league`, `${player.nickname} зареєструвався в лізі`, `/players/${player.id}`, tournament.id);
    return { registrationId: reg.id, playerId: player.id };
  });
  return { ...result, steam: { status: check.status, message: check.message, hours: check.cs2Minutes != null ? Math.floor(check.cs2Minutes / 60) : null } };
}

export async function registerTeam(raw: TeamRegistration) {
  const input = { ...raw, players: raw.players.map(withEmail) };
  const { settings, tournament } = await assertRegistrationOpen();
  if (input.players.length !== settings.teamSize) fail(400, 'team_size', { size: settings.teamSize });
  if (input.captainIndex >= input.players.length) fail(400, 'captain_invalid');
  const lower = (f: (p: TeamRegistration['players'][number]) => string) => input.players.map((p) => f(p).toLowerCase());
  for (const [list, code] of [[lower((p) => p.email).filter((e) => !isPlaceholderEmail(e)), 'duplicate_email_in_team'], [lower((p) => p.nickname), 'duplicate_nick_in_team']] as const) {
    if (new Set(list).size !== list.length) fail(400, code);
  }
  const urls = input.players.map((p) => { precheckSteamUrl(p.steamUrl, p.nickname); return canonicalProfileUrl(parseSteamUrl(p.steamUrl)!).toLowerCase(); });
  if (new Set(urls).size !== urls.length) fail(400, 'duplicate_steam_in_team');
  for (const p of input.players) checkCorporateEmail(p.email);
  const [existingTeam] = await db.select().from(schema.teams)
    .where(and(eq(schema.teams.tournamentId, tournament.id), eq(sql`lower(${schema.teams.name})`, input.teamName.toLowerCase()), ne(schema.teams.status, 'REJECTED')));
  if (existingTeam) fail(409, 'team_name_taken');

  const checks = await Promise.all(input.players.map((p) => checkSteamProfile(p.steamUrl, settings.minSteamHours)));
  const ids = checks.map((c) => c.steamId64).filter(Boolean);
  if (new Set(ids).size !== ids.length) fail(400, 'duplicate_steam_in_team');

  const result = await db.transaction(async (tx) => {
    const players = [];
    for (let i = 0; i < input.players.length; i++) players.push(await upsertPlayer(tx, input.players[i], checks[i], { freeAgent: false, forTeam: true }));
    const [team] = await tx.insert(schema.teams).values({
      tournamentId: tournament.id, name: input.teamName, tag: input.tag.toUpperCase(), logoUrl: input.logoUrl || null, captainId: players[input.captainIndex].id,
    }).returning();
    for (const p of players) {
      await tx.insert(schema.teamMembers).values({ teamId: team.id, playerId: p.id, role: 'STARTER' });
      if (p.freeAgent) await tx.update(schema.playerProfiles).set({ freeAgent: false }).where(eq(schema.playerProfiles.id, p.id));
    }
    const [reg] = await tx.insert(schema.registrations).values({
      tournamentId: tournament.id, type: 'TEAM', teamId: team.id, contactEmail: input.players[input.captainIndex].email.toLowerCase(),
    }).returning();
    await activity(tx, 'registration', `Team ${team.name} registered`, `Команда ${team.name} зареєструвалася`, `/teams/${team.id}`, tournament.id);
    return { registrationId: reg.id, teamId: team.id };
  });
  return {
    ...result,
    players: input.players.map((p, i) => ({ nickname: p.nickname, status: checks[i].status, message: checks[i].message, hours: checks[i].cs2Minutes != null ? Math.floor(checks[i].cs2Minutes! / 60) : null })),
  };
}

// ---------- Accounts ----------
async function uniqueUsername(tx: Tx, nickname: string) {
  const base = (nickname.toLowerCase().normalize('NFKD').replace(/[^a-z0-9_.]/g, '').slice(0, 18)) || 'player';
  for (let i = 0; i < 500; i++) {
    const candidate = i === 0 ? base : `${base}${i + 1}`;
    const [u] = await tx.select({ id: schema.users.id }).from(schema.users).where(eq(sql`lower(${schema.users.username})`, candidate));
    if (!u) return candidate;
  }
  return `${base}${Date.now().toString(36)}`;
}

export type Onboarding = { playerId: string; nickname: string; username: string; email: string; activationLink: string | null; emailed: boolean };

// Creates (once) the user account, PLAYER role, wallet and the one-time welcome bonus for an approved player.
export async function createAccountForPlayer(tx: Tx, playerId: string, startingBalance: number): Promise<Onboarding & { token: string | null }> {
  const [player] = await tx.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.id, playerId)).for('update');
  if (!player) fail(404, 'player_not_found');
  let userId = player.userId;
  let token: string | null = null;
  let username: string;
  if (!userId) {
    const [existing] = await tx.select().from(schema.users).where(eq(sql`lower(${schema.users.email})`, player.email.toLowerCase()));
    if (existing) { userId = existing.id; username = existing.username; } else {
      username = await uniqueUsername(tx, player.nickname);
      const [u] = await tx.insert(schema.users).values({ username, email: player.email.toLowerCase(), status: 'PENDING_ACTIVATION', mustChangePassword: true }).returning();
      userId = u.id;
      token = await issueAuthToken(tx, userId, 'ACTIVATION', 72);
    }
    await tx.update(schema.playerProfiles).set({ userId, approved: true }).where(eq(schema.playerProfiles.id, playerId));
  } else {
    const [u] = await tx.select().from(schema.users).where(eq(schema.users.id, userId));
    username = u.username;
    await tx.update(schema.playerProfiles).set({ approved: true }).where(eq(schema.playerProfiles.id, playerId));
  }
  const [role] = await tx.select().from(schema.roles).where(eq(schema.roles.key, 'PLAYER'));
  if (role) await tx.insert(schema.userRoles).values({ userId: userId!, roleId: role.id }).onConflictDoNothing();
  // Coins come from the entry donation (× coinsPerUah); a donation recorded before approval is credited now.
  void startingBalance;
  await ensureWallet(tx, userId!);
  await syncDonationCoins(tx, userId!);
  await notify(tx, userId, 'registration', 'Заявку схвалено', 'Ласкаво просимо до Appexoft Christmas CS2 League!', '/me');
  return { playerId, nickname: player.nickname, username: username!, email: player.email, token, activationLink: token ? `${appUrl()}/activate/${token}` : null, emailed: false };
}

async function deliverOnboarding(list: (Onboarding & { token: string | null })[]) {
  const s = await getSettings();
  const out: Onboarding[] = [];
  for (const o of list) {
    let emailed = false;
    if (o.activationLink && s.notifications.emailOnboarding && mailConfigured() && !isPlaceholderEmail(o.email)) {
      emailed = await sendMail(o.email, 'Your Appexoft Christmas CS2 League account',
        `Hi ${o.nickname}!\n\nYour registration was approved. Username: ${o.username}\nSet your password here (valid 72 hours): ${o.activationLink}\n\nYou get ${s.donations.coinsPerUah} AppexCoins for every hryvnia of your entry donation.\n\n— Appexoft`);
    }
    out.push({ playerId: o.playerId, nickname: o.nickname, username: o.username, email: o.email, emailed, activationLink: emailed ? null : o.activationLink });
  }
  return out;
}

export async function approveRegistration(actor: Actor, registrationId: string) {
  const s = await getSettings();
  const created = await db.transaction(async (tx) => {
    const [reg] = await tx.select().from(schema.registrations).where(eq(schema.registrations.id, registrationId)).for('update');
    if (!reg) fail(404, 'not_found');
    if (reg.status !== 'PENDING') fail(400, 'already_reviewed');
    const playerIds: string[] = [];
    if (reg.type === 'SOLO') playerIds.push(reg.playerId!);
    else {
      const members = await tx.select().from(schema.teamMembers).where(and(eq(schema.teamMembers.teamId, reg.teamId!), eq(schema.teamMembers.active, true)));
      const starters = members.filter((m) => m.role === 'STARTER');
      if (starters.length !== s.teamSize) fail(400, 'team_size', { size: s.teamSize });
      playerIds.push(...members.map((m) => m.playerId));
    }
    const rows = await tx.select({ id: schema.playerProfiles.id, nick: schema.playerProfiles.nickname, status: schema.steamAccounts.status })
      .from(schema.playerProfiles).leftJoin(schema.steamAccounts, eq(schema.steamAccounts.id, schema.playerProfiles.steamAccountId))
      .where(inArray(schema.playerProfiles.id, playerIds));
    const unverified = rows.filter((r) => r.status !== 'VERIFIED');
    if (unverified.length) fail(400, 'steam_not_verified', { nicks: unverified.map((r) => r.nick).join(', ') });
    const accounts = [];
    for (const pid of playerIds) accounts.push(await createAccountForPlayer(tx, pid, s.startingBalance));
    if (reg.type === 'TEAM') {
      const [team] = await tx.update(schema.teams).set({ status: 'APPROVED' }).where(eq(schema.teams.id, reg.teamId!)).returning();
      await activity(tx, 'team_approved', `Team ${team.name} joined the league`, `Команда ${team.name} в лізі`, `/teams/${team.id}`, reg.tournamentId);
      for (const a of accounts) {
        const [p] = await tx.select({ userId: schema.playerProfiles.userId }).from(schema.playerProfiles).where(eq(schema.playerProfiles.id, a.playerId));
        await notify(tx, p.userId, 'team', `Команду ${team.name} схвалено`, 'Склад підтверджено.', `/teams/${team.id}`);
      }
    }
    await tx.update(schema.registrations).set({ status: 'APPROVED', reviewedById: actor.id, reviewedAt: new Date() }).where(eq(schema.registrations.id, reg.id));
    await audit(tx, actor, 'registration.approve', 'registration', reg.id, { status: 'PENDING' }, { status: 'APPROVED', players: accounts.map((a) => a.username) });
    return accounts;
  });
  return deliverOnboarding(created);
}

export async function rejectRegistration(actor: Actor, registrationId: string, reason: string) {
  if (!reason?.trim()) fail(400, 'reason_required');
  await db.transaction(async (tx) => {
    const [reg] = await tx.select().from(schema.registrations).where(eq(schema.registrations.id, registrationId)).for('update');
    if (!reg) fail(404, 'not_found');
    if (reg.status !== 'PENDING') fail(400, 'already_reviewed');
    await tx.update(schema.registrations).set({ status: 'REJECTED', reason, reviewedById: actor.id, reviewedAt: new Date() }).where(eq(schema.registrations.id, reg.id));
    if (reg.type === 'TEAM') {
      await tx.update(schema.teams).set({ status: 'REJECTED' }).where(eq(schema.teams.id, reg.teamId!));
      await tx.update(schema.teamMembers).set({ active: false, leftAt: new Date() }).where(eq(schema.teamMembers.teamId, reg.teamId!));
    } else {
      await tx.update(schema.playerProfiles).set({ freeAgent: false }).where(eq(schema.playerProfiles.id, reg.playerId!));
    }
    await audit(tx, actor, 'registration.reject', 'registration', reg.id, { status: 'PENDING' }, { status: 'REJECTED' }, reason);
  });
}

// Re-run the automatic Steam check (e.g. after the player made game details public).
export async function recheckSteam(actor: Actor, playerId: string) {
  const s = await getSettings();
  const [row] = await db.select({ acc: schema.steamAccounts }).from(schema.playerProfiles)
    .innerJoin(schema.steamAccounts, eq(schema.steamAccounts.id, schema.playerProfiles.steamAccountId)).where(eq(schema.playerProfiles.id, playerId));
  if (!row) fail(404, 'player_not_found');
  const check = await checkSteamProfile(row.acc.profileUrl, s.minSteamHours);
  await db.transaction(async (tx) => {
    if (check.steamId64) {
      const [dupe] = await tx.select().from(schema.steamAccounts).where(and(eq(schema.steamAccounts.steamId64, check.steamId64), ne(schema.steamAccounts.id, row.acc.id)));
      if (dupe) fail(409, 'steam_already_registered', { nick: '' });
    }
    await recordSteamCheck(tx, row.acc.id, check, 'AUTO', actor.id);
    await audit(tx, actor, 'steam.recheck', 'player', playerId, { status: row.acc.status }, { status: check.status, message: check.message });
  });
  return check;
}

// Manual review decision, with mandatory note. Hours are what the reviewer saw (e.g. screenshot), never invented by the system.
export async function manualSteamDecision(actor: Actor, playerId: string, decision: 'VERIFIED' | 'REJECTED', note: string, hours: number | null) {
  if (!note?.trim()) fail(400, 'reason_required');
  await db.transaction(async (tx) => {
    const [row] = await tx.select({ acc: schema.steamAccounts, player: schema.playerProfiles }).from(schema.playerProfiles)
      .innerJoin(schema.steamAccounts, eq(schema.steamAccounts.id, schema.playerProfiles.steamAccountId)).where(eq(schema.playerProfiles.id, playerId));
    if (!row) fail(404, 'player_not_found');
    await recordSteamCheck(tx, row.acc.id, {
      status: decision, steamId64: row.acc.steamId64, visibility: row.acc.visibility, cs2Minutes: hours != null ? hours * 60 : row.acc.cs2Minutes,
      personaName: row.acc.personaName, avatarUrl: row.acc.avatarUrl, message: `Manual review: ${note}`,
    }, 'MANUAL', actor.id);
    await notify(tx, row.player.userId, 'steam', decision === 'VERIFIED' ? 'Steam-профіль підтверджено' : 'Steam-профіль не пройшов перевірку', note);
    await audit(tx, actor, 'steam.manual_review', 'player', playerId, { status: row.acc.status }, { status: decision, hours }, note);
  });
}

// ---------- Free agents & rosters ----------
export async function freeAgents() {
  const t = await requireCurrentTournament();
  const rows = await db.select({ player: schema.playerProfiles, steam: schema.steamAccounts, reg: schema.registrations })
    .from(schema.playerProfiles)
    .leftJoin(schema.steamAccounts, eq(schema.steamAccounts.id, schema.playerProfiles.steamAccountId))
    .innerJoin(schema.registrations, and(eq(schema.registrations.playerId, schema.playerProfiles.id), eq(schema.registrations.tournamentId, t.id)))
    .where(and(eq(schema.playerProfiles.freeAgent, true), ne(schema.registrations.status, 'REJECTED'),
      sql`not exists (select 1 from team_members tm where tm.player_id = ${schema.playerProfiles.id} and tm.active)`));
  return rows;
}

async function rosterCount(tx: Tx, teamId: string) {
  const rows = await tx.select({ id: schema.teamMembers.id }).from(schema.teamMembers).where(and(eq(schema.teamMembers.teamId, teamId), eq(schema.teamMembers.active, true)));
  return rows.length;
}

export async function addPlayerToTeam(tx: Tx, actor: Actor, teamId: string, playerId: string, role: 'STARTER' | 'SUBSTITUTE' = 'STARTER') {
  const s = await getSettings(tx);
  if (await activeTeamOf(tx, playerId)) fail(409, 'already_in_team', { nick: '' });
  if (role === 'STARTER') {
    const starters = await tx.select({ id: schema.teamMembers.id }).from(schema.teamMembers)
      .where(and(eq(schema.teamMembers.teamId, teamId), eq(schema.teamMembers.active, true), eq(schema.teamMembers.role, 'STARTER')));
    if (starters.length >= s.teamSize) fail(400, 'roster_full');
  }
  await tx.insert(schema.teamMembers).values({ teamId, playerId, role });
  await tx.update(schema.playerProfiles).set({ freeAgent: false }).where(eq(schema.playerProfiles.id, playerId));
  await tx.update(schema.teamInvites).set({ status: 'CANCELLED' }).where(and(eq(schema.teamInvites.playerId, playerId), eq(schema.teamInvites.status, 'PENDING')));
  await audit(tx, actor, 'team.add_player', 'team', teamId, null, { playerId, role });
}

export async function removePlayerFromTeam(tx: Tx, actor: Actor, teamId: string, playerId: string, reason: string) {
  const [m] = await tx.select().from(schema.teamMembers)
    .where(and(eq(schema.teamMembers.teamId, teamId), eq(schema.teamMembers.playerId, playerId), eq(schema.teamMembers.active, true)));
  if (!m) fail(404, 'not_found');
  await tx.update(schema.teamMembers).set({ active: false, leftAt: new Date() }).where(eq(schema.teamMembers.id, m.id));
  const [team] = await tx.select().from(schema.teams).where(eq(schema.teams.id, teamId));
  if (team.captainId === playerId) {
    const [next] = await tx.select().from(schema.teamMembers).where(and(eq(schema.teamMembers.teamId, teamId), eq(schema.teamMembers.active, true)));
    await tx.update(schema.teams).set({ captainId: next?.playerId ?? null }).where(eq(schema.teams.id, teamId));
  }
  await audit(tx, actor, 'team.remove_player', 'team', teamId, { playerId }, null, reason);
}

// Admins build teams from the free-agent pool.
export async function createTeamFromPlayers(actor: Actor, input: { name: string; tag: string; logoUrl?: string | null; playerIds: string[]; captainId: string }) {
  const t = await requireCurrentTournament();
  return db.transaction(async (tx) => {
    const [dupe] = await tx.select().from(schema.teams).where(and(eq(schema.teams.tournamentId, t.id), eq(sql`lower(${schema.teams.name})`, input.name.toLowerCase()), ne(schema.teams.status, 'REJECTED')));
    if (dupe) fail(409, 'team_name_taken');
    if (!input.playerIds.includes(input.captainId)) fail(400, 'captain_invalid');
    const [team] = await tx.insert(schema.teams).values({ tournamentId: t.id, name: input.name, tag: input.tag.toUpperCase(), logoUrl: input.logoUrl || null, captainId: input.captainId, status: 'PENDING' }).returning();
    for (const pid of input.playerIds) await addPlayerToTeam(tx, actor, team.id, pid);
    await tx.insert(schema.registrations).values({ tournamentId: t.id, type: 'TEAM', teamId: team.id, contactEmail: 'admin-created' });
    await audit(tx, actor, 'team.create_from_pool', 'team', team.id, null, input);
    return team;
  });
}

export async function invitePlayer(actor: Actor, teamId: string, playerId: string, byCaptainPlayerId?: string) {
  return db.transaction(async (tx) => {
    const [team] = await tx.select().from(schema.teams).where(eq(schema.teams.id, teamId));
    if (!team) fail(404, 'not_found');
    if (byCaptainPlayerId && team.captainId !== byCaptainPlayerId) fail(403, 'forbidden');
    if (await activeTeamOf(tx, playerId)) fail(409, 'already_in_team', { nick: '' });
    const s = await getSettings(tx);
    if (await rosterCount(tx, teamId) >= s.teamSize + 2) fail(400, 'roster_full');
    const [inv] = await tx.insert(schema.teamInvites).values({ teamId, playerId, invitedById: actor.id }).onConflictDoNothing().returning();
    const [p] = await tx.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.id, playerId));
    await notify(tx, p.userId, 'invite', `Запрошення від ${team.name}`, 'Відкрийте профіль, щоб прийняти або відхилити.', '/me');
    await audit(tx, actor, 'team.invite', 'team', teamId, null, { playerId });
    return inv;
  });
}

export async function respondInvite(actor: Actor, inviteId: string, playerId: string, accept: boolean) {
  await db.transaction(async (tx) => {
    const [inv] = await tx.select().from(schema.teamInvites).where(and(eq(schema.teamInvites.id, inviteId), eq(schema.teamInvites.playerId, playerId), eq(schema.teamInvites.status, 'PENDING'))).for('update');
    if (!inv) fail(404, 'not_found');
    await tx.update(schema.teamInvites).set({ status: accept ? 'ACCEPTED' : 'DECLINED' }).where(eq(schema.teamInvites.id, inv.id));
    if (accept) {
      const s = await getSettings(tx);
      const starters = await tx.select({ id: schema.teamMembers.id }).from(schema.teamMembers)
        .where(and(eq(schema.teamMembers.teamId, inv.teamId), eq(schema.teamMembers.active, true), eq(schema.teamMembers.role, 'STARTER')));
      await addPlayerToTeam(tx, actor, inv.teamId, playerId, starters.length >= s.teamSize ? 'SUBSTITUTE' : 'STARTER');
      const [team] = await tx.select().from(schema.teams).where(eq(schema.teams.id, inv.teamId));
      const [cap] = team.captainId ? await tx.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.id, team.captainId)) : [];
      await notify(tx, cap?.userId, 'team', 'Запрошення прийнято', 'Вільний гравець приєднався до складу.', `/teams/${team.id}`);
    }
  });
}

export async function pendingInvitesFor(playerId: string) {
  return db.select({ invite: schema.teamInvites, team: schema.teams }).from(schema.teamInvites)
    .innerJoin(schema.teams, eq(schema.teams.id, schema.teamInvites.teamId))
    .where(and(eq(schema.teamInvites.playerId, playerId), eq(schema.teamInvites.status, 'PENDING')));
}


// Admin tool: a clearly labelled test team (fake Steam ids, manually verified) to try the approval and match flows.
export async function createTestTeam(actor: Actor) {
  const t = await requireCurrentTournament();
  const s = await getSettings();
  return db.transaction(async (tx) => {
    const n = crypto.randomInt(100, 999);
    const players = [];
    for (let i = 1; i <= s.teamSize; i++) {
      const nick = `test${n}_${i}`;
      const steamId64 = `765611999${String(n).padStart(3, '0')}${String(i).padStart(5, '0')}`;
      const [acc] = await tx.insert(schema.steamAccounts).values({ profileUrl: `https://steamcommunity.com/profiles/${steamId64}`, steamId64 }).returning();
      await recordSteamCheck(tx, acc.id, { status: 'VERIFIED', steamId64, visibility: 'UNKNOWN', cs2Minutes: null, personaName: nick, avatarUrl: null, message: 'TEST DATA: not a real Steam account' }, 'MANUAL', actor.id);
      const [p] = await tx.insert(schema.playerProfiles).values({ fullName: `Test Player ${i}`, nickname: nick, email: placeholderEmail(), steamAccountId: acc.id }).returning();
      players.push(p);
    }
    const [team] = await tx.insert(schema.teams).values({ tournamentId: t.id, name: `Test Team ${n}`, tag: `T${n}`.slice(0, 4), captainId: players[0].id }).returning();
    for (const p of players) await tx.insert(schema.teamMembers).values({ teamId: team.id, playerId: p.id, role: 'STARTER' });
    await tx.insert(schema.registrations).values({ tournamentId: t.id, type: 'TEAM', teamId: team.id, contactEmail: 'test-data' });
    await audit(tx, actor, 'team.create_test', 'team', team.id, null, { name: team.name, players: players.map((p) => p.nickname) });
    return team;
  });
}
