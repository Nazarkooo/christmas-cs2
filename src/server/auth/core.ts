import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { and, eq, gt, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db, schema, type Executor } from '@/db';
import type { Permission } from '@/lib/permissions';
import { fail } from '../errors';

export const SESSION_COOKIE = 'appex_session';
export const SESSION_DAYS = 14;

export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

export async function hashPassword(pw: string) { return bcrypt.hash(pw, 12); }
export async function verifyPassword(pw: string, hash: string | null) { return !!hash && bcrypt.compare(pw, hash); }

export function checkPasswordPolicy(pw: string) {
  if (pw.length < 10 || !/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) fail(400, 'weak_password');
}

export async function createSession(userId: string, meta: { ip?: string | null; ua?: string | null } = {}) {
  const token = randomToken();
  await db.insert(schema.sessions).values({
    tokenHash: sha256(token), userId, ip: meta.ip || null, userAgent: meta.ua?.slice(0, 300) || null,
    expiresAt: new Date(Date.now() + SESSION_DAYS * 864e5),
  });
  await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, userId));
  return token;
}

export async function destroySession(token: string) {
  await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, sha256(token)));
}

export async function destroyAllSessions(ex: Executor, userId: string) {
  await ex.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
}

// One-time activation / reset link token (stored hashed).
export async function issueAuthToken(ex: Executor, userId: string, type: 'ACTIVATION' | 'PASSWORD_RESET', hours = 72) {
  const token = randomToken();
  await ex.update(schema.authTokens).set({ usedAt: new Date() })
    .where(and(eq(schema.authTokens.userId, userId), eq(schema.authTokens.type, type), isNull(schema.authTokens.usedAt)));
  await ex.insert(schema.authTokens).values({ tokenHash: sha256(token), userId, type, expiresAt: new Date(Date.now() + hours * 36e5) });
  return token;
}

export async function consumeAuthToken(token: string, newPassword: string) {
  checkPasswordPolicy(newPassword);
  const hash = await hashPassword(newPassword);
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(schema.authTokens)
      .where(and(eq(schema.authTokens.tokenHash, sha256(token)), isNull(schema.authTokens.usedAt), gt(schema.authTokens.expiresAt, new Date())))
      .for('update');
    if (!row) fail(400, 'invalid_token');
    const [user] = await tx.select().from(schema.users).where(eq(schema.users.id, row.userId));
    if (!user || user.status === 'SUSPENDED') fail(403, 'account_suspended');
    await tx.update(schema.authTokens).set({ usedAt: new Date() }).where(eq(schema.authTokens.id, row.id));
    await tx.update(schema.users).set({ passwordHash: hash, mustChangePassword: false, status: 'ACTIVE', updatedAt: new Date() })
      .where(eq(schema.users.id, row.userId));
    await destroyAllSessions(tx, row.userId);
    return user;
  });
}

export type UserContext = {
  id: string; username: string; email: string; status: string; mustChangePassword: boolean; lang: string;
  roles: string[]; permissions: Set<Permission>;
  player: { id: string; nickname: string; avatarUrl: string | null } | null;
  balance: number | null;
};

export async function loadUserContext(userId: string): Promise<UserContext | null> {
  const user = await db.query.users.findFirst({
    where: eq(schema.users.id, userId),
    with: { wallet: true, player: true, userRoles: { with: { role: true } } },
  });
  if (!user) return null;
  const roleIds = user.userRoles.map((ur) => ur.roleId);
  const perms = roleIds.length
    ? await db.select({ p: schema.rolePermissions.permission }).from(schema.rolePermissions).where(inArray(schema.rolePermissions.roleId, roleIds))
    : [];
  return {
    id: user.id, username: user.username, email: user.email, status: user.status, mustChangePassword: user.mustChangePassword, lang: user.lang,
    roles: user.userRoles.map((ur) => ur.role.key),
    permissions: new Set(perms.map((x) => x.p as Permission)),
    player: user.player ? { id: user.player.id, nickname: user.player.nickname, avatarUrl: user.player.avatarUrl } : null,
    balance: user.wallet ? user.wallet.balance : null,
  };
}

export async function userFromSessionToken(token: string | undefined | null) {
  if (!token) return null;
  const [s] = await db.select().from(schema.sessions)
    .where(and(eq(schema.sessions.tokenHash, sha256(token)), gt(schema.sessions.expiresAt, new Date())));
  if (!s) return null;
  const ctx = await loadUserContext(s.userId);
  if (!ctx || ctx.status !== 'ACTIVE') return null;
  return ctx;
}

export function can(user: UserContext | null, p: Permission) {
  return !!user && user.permissions.has(p);
}

export async function login(identifier: string, password: string) {
  const id = identifier.trim().toLowerCase();
  let user = await db.query.users.findFirst({
    where: (u, { or, eq: e, sql }) => or(e(sql`lower(${u.username})`, id), e(sql`lower(${u.email})`, id)),
  });
  // Players can also log in with their CS2 nickname exactly as registered.
  if (!user) {
    const [p] = await db.select({ userId: schema.playerProfiles.userId }).from(schema.playerProfiles)
      .where(and(eq(sql`lower(${schema.playerProfiles.nickname})`, id), isNotNull(schema.playerProfiles.userId)));
    if (p?.userId) user = await db.query.users.findFirst({ where: (u, { eq: e }) => e(u.id, p.userId!) });
  }
  // Constant-ish work whether or not the user exists.
  const ok = await verifyPassword(password, user?.passwordHash || '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvali');
  if (!user || !ok) fail(401, 'invalid_credentials');
  if (user!.status === 'SUSPENDED') fail(403, 'account_suspended');
  if (user!.status !== 'ACTIVE') fail(403, 'account_not_activated');
  return user!;
}
