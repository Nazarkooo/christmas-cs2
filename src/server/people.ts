// Account, player, team, role, vote and notification services used by the admin and player actions.
import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { audit, type Actor } from './audit';
import { checkPasswordPolicy, destroyAllSessions, hashPassword, issueAuthToken, verifyPassword } from './auth/core';
import { fail } from './errors';
import { appUrl, mailConfigured, sendMail } from './mailer';
import { activity, notify } from './notify';
import { addPlayerToTeam, removePlayerFromTeam } from './registration';
import { requireCurrentTournament } from './tournament/current';

export async function setUserStatus(actor: Actor, userId: string, status: 'ACTIVE' | 'SUSPENDED', reason: string) {
  if (!reason?.trim()) fail(400, 'reason_required');
  if (userId === actor.id) fail(400, 'forbidden_self');
  await db.transaction(async (tx) => {
    const [u] = await tx.select().from(schema.users).where(eq(schema.users.id, userId)).for('update');
    if (!u) fail(404, 'not_found');
    const next = status === 'ACTIVE' && !u.passwordHash ? 'PENDING_ACTIVATION' : status;
    await tx.update(schema.users).set({ status: next, updatedAt: new Date() }).where(eq(schema.users.id, userId));
    if (status === 'SUSPENDED') await destroyAllSessions(tx, userId);
    await audit(tx, actor, status === 'SUSPENDED' ? 'user.suspend' : 'user.unsuspend', 'user', userId, { status: u.status }, { status: next }, reason);
  });
}

// Issues a one-time reset (or activation) link. Shown once to the admin unless e-mail delivery is configured.
export async function issueResetLink(actor: Actor, userId: string) {
  const res = await db.transaction(async (tx) => {
    const [u] = await tx.select().from(schema.users).where(eq(schema.users.id, userId));
    if (!u) fail(404, 'not_found');
    const type = u.passwordHash ? 'PASSWORD_RESET' : 'ACTIVATION';
    const token = await issueAuthToken(tx, userId, type, type === 'ACTIVATION' ? 72 : 24);
    await tx.update(schema.users).set({ mustChangePassword: true }).where(eq(schema.users.id, userId));
    await audit(tx, actor, 'user.reset_link', 'user', userId, null, { type });
    return { u, link: `${appUrl()}/${type === 'ACTIVATION' ? 'activate' : 'reset'}/${token}` };
  });
  const emailed = mailConfigured() && await sendMail(res.u.email, 'Appexoft CS2 League — set your password', `Use this link to set your password: ${res.link}`);
  return { emailed, link: emailed ? null : res.link, username: res.u.username };
}

export async function requestPasswordReset(email: string) {
  const [u] = await db.select().from(schema.users).where(eq(sql`lower(${schema.users.email})`, email.toLowerCase()));
  if (!u || u.status === 'SUSPENDED' || !mailConfigured()) return;
  const token = await db.transaction((tx) => issueAuthToken(tx, u.id, 'PASSWORD_RESET', 2));
  await sendMail(u.email, 'Appexoft CS2 League — password reset', `Reset your password (valid 2 hours): ${appUrl()}/reset/${token}`);
}

export async function changePassword(userId: string, current: string | null, next: string, opts: { keepSessionToken?: string } = {}) {
  checkPasswordPolicy(next);
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!u) fail(404, 'not_found');
  if (!u.mustChangePassword && !(await verifyPassword(current || '', u.passwordHash))) fail(400, 'invalid_credentials');
  const hash = await hashPassword(next);
  await db.transaction(async (tx) => {
    await tx.update(schema.users).set({ passwordHash: hash, mustChangePassword: false, updatedAt: new Date() }).where(eq(schema.users.id, userId));
    if (opts.keepSessionToken) {
      const { sha256 } = await import('./auth/core');
      await tx.delete(schema.sessions).where(and(eq(schema.sessions.userId, userId), ne(schema.sessions.tokenHash, sha256(opts.keepSessionToken))));
    }
  });
}

export async function setRoles(actor: Actor, userId: string, roleKeys: string[]) {
  if (userId === actor.id) fail(400, 'forbidden_self');
  await db.transaction(async (tx) => {
    const roles = await tx.select().from(schema.roles);
    const wanted = roles.filter((r) => roleKeys.includes(r.key));
    const before = await tx.select({ key: schema.roles.key }).from(schema.userRoles).innerJoin(schema.roles, eq(schema.roles.id, schema.userRoles.roleId)).where(eq(schema.userRoles.userId, userId));
    if (before.some((r) => r.key === 'SUPER_ADMIN') && !roleKeys.includes('SUPER_ADMIN')) {
      const superRole = roles.find((r) => r.key === 'SUPER_ADMIN')!;
      const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.userRoles).where(eq(schema.userRoles.roleId, superRole.id));
      if (n <= 1) fail(400, 'last_super_admin');
    }
    await tx.delete(schema.userRoles).where(eq(schema.userRoles.userId, userId));
    for (const r of wanted) await tx.insert(schema.userRoles).values({ userId, roleId: r.id });
    await audit(tx, actor, 'user.roles', 'user', userId, before.map((b) => b.key), wanted.map((w) => w.key));
  });
}

// Staff accounts for organisers who do not play.
export async function createStaffUser(actor: Actor, input: { username: string; email: string; roles: string[] }) {
  const res = await db.transaction(async (tx) => {
    const [dupe] = await tx.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${input.email.toLowerCase()} or lower(${schema.users.username}) = ${input.username.toLowerCase()}`);
    if (dupe) fail(409, 'email_already_registered', { email: input.email });
    const [u] = await tx.insert(schema.users).values({ username: input.username, email: input.email.toLowerCase(), status: 'PENDING_ACTIVATION' }).returning();
    const roles = await tx.select().from(schema.roles).where(inArray(schema.roles.key, input.roles.length ? input.roles : ['MODERATOR']));
    for (const r of roles) await tx.insert(schema.userRoles).values({ userId: u.id, roleId: r.id });
    const token = await issueAuthToken(tx, u.id, 'ACTIVATION', 72);
    await audit(tx, actor, 'user.create_staff', 'user', u.id, null, { username: u.username, roles: input.roles });
    return { u, link: `${appUrl()}/activate/${token}` };
  });
  return { username: res.u.username, link: res.link };
}

export async function updatePlayerProfile(actor: Actor, playerId: string, patch: { fullName?: string; nickname?: string; discord?: string; telegram?: string; email?: string; avatarUrl?: string | null; freeAgent?: boolean }) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.id, playerId)).for('update');
    if (!before) fail(404, 'player_not_found');
    if (patch.nickname && patch.nickname.toLowerCase() !== before.nickname.toLowerCase()) {
      const [d] = await tx.select().from(schema.playerProfiles).where(eq(sql`lower(${schema.playerProfiles.nickname})`, patch.nickname.toLowerCase()));
      if (d) fail(409, 'nickname_taken', { nick: patch.nickname });
    }
    const [after] = await tx.update(schema.playerProfiles).set(patch).where(eq(schema.playerProfiles.id, playerId)).returning();
    await audit(tx, actor, 'player.update', 'player', playerId, before, after);
  });
}

export async function updateTeam(actor: Actor, teamId: string, patch: { name?: string; tag?: string; logoUrl?: string | null; captainId?: string; status?: 'APPROVED' | 'DISQUALIFIED' | 'PENDING' }, reason?: string) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(schema.teams).where(eq(schema.teams.id, teamId)).for('update');
    if (!before) fail(404, 'not_found');
    if (patch.status === 'DISQUALIFIED' && !reason?.trim()) fail(400, 'reason_required');
    if (patch.name && patch.name.toLowerCase() !== before.name.toLowerCase()) {
      const [d] = await tx.select().from(schema.teams).where(and(eq(schema.teams.tournamentId, before.tournamentId), eq(sql`lower(${schema.teams.name})`, patch.name.toLowerCase())));
      if (d) fail(409, 'team_name_taken');
    }
    if (patch.captainId) {
      const [m] = await tx.select().from(schema.teamMembers).where(and(eq(schema.teamMembers.teamId, teamId), eq(schema.teamMembers.playerId, patch.captainId), eq(schema.teamMembers.active, true)));
      if (!m) fail(400, 'captain_invalid');
    }
    const [after] = await tx.update(schema.teams).set({ ...patch, tag: patch.tag?.toUpperCase() }).where(eq(schema.teams.id, teamId)).returning();
    if (patch.status === 'DISQUALIFIED') {
      await activity(tx, 'team', `${before.name} was disqualified`, `${before.name} дискваліфіковано`, `/teams/${teamId}`, before.tournamentId);
    }
    await audit(tx, actor, 'team.update', 'team', teamId, before, after, reason);
  });
}

export async function rosterChange(actor: Actor, teamId: string, op: { add?: { playerId: string; role: 'STARTER' | 'SUBSTITUTE' }; remove?: { playerId: string; reason: string } }) {
  await db.transaction(async (tx) => {
    if (op.remove) await removePlayerFromTeam(tx, actor, teamId, op.remove.playerId, op.remove.reason);
    if (op.add) await addPlayerToTeam(tx, actor, teamId, op.add.playerId, op.add.role);
  });
}

export async function castVote(userId: string, playerId: string) {
  const t = await requireCurrentTournament();
  if (t.status === 'COMPLETED') fail(400, 'vote_closed');
  const [me] = await db.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.userId, userId));
  if (me?.id === playerId) fail(400, 'vote_self');
  const [target] = await db.select().from(schema.playerProfiles).where(and(eq(schema.playerProfiles.id, playerId), eq(schema.playerProfiles.approved, true)));
  if (!target) fail(404, 'player_not_found');
  await db.insert(schema.votes).values({ tournamentId: t.id, voterId: userId, playerId })
    .onConflictDoUpdate({ target: [schema.votes.tournamentId, schema.votes.voterId], set: { playerId, createdAt: new Date() } });
}

export async function markNotificationsRead(userId: string, ids?: string[]) {
  const cond = ids?.length ? and(eq(schema.notifications.userId, userId), inArray(schema.notifications.id, ids)) : eq(schema.notifications.userId, userId);
  await db.update(schema.notifications).set({ readAt: new Date() }).where(and(cond, isNull(schema.notifications.readAt)));
}

export async function broadcast(actor: Actor, title: string, body: string, link?: string) {
  await db.transaction(async (tx) => {
    const users = await tx.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.status, 'ACTIVE'));
    for (const u of users) await notify(tx, u.id, 'announcement', title, body, link);
    await audit(tx, actor, 'notifications.broadcast', 'notification', null, null, { title, body, recipients: users.length });
  });
}
