// Donations → AppexCoins. Organisers record what each person sent to the monobank jars
// (players → prize pool jar, spectators → charity jar); every hryvnia gives `coinsPerUah` coins.
// Coins are topped up to (total donated × rate); an earlier welcome bonus counts towards it, so nobody is paid twice.
import crypto from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { db, schema, type Tx } from '@/db';
import { NO_EMAIL_DOMAIN } from '@/lib/validation';
import { audit, type Actor } from './audit';
import { hashPassword } from './auth/core';
import { fail, pgCode } from './errors';
import { notify } from './notify';
import { getSettings } from './settings';
import { ensureWallet, postLedger } from './wallet';

async function donatedBy(tx: Tx, userId: string) {
  const [player] = await tx.select({ id: schema.playerProfiles.id }).from(schema.playerProfiles).where(eq(schema.playerProfiles.userId, userId));
  const r = await tx.execute(sql`select coalesce(sum(amount),0)::int as total from donations where user_id = ${userId} ${player ? sql`or player_id = ${player.id}` : sql``}`);
  return (r.rows[0] as { total: number }).total;
}

/** Brings the user's donation coins up to total × rate. Idempotent per target amount. */
export async function syncDonationCoins(tx: Tx, userId: string) {
  const s = await getSettings(tx);
  const target = Math.floor((await donatedBy(tx, userId)) * s.donations.coinsPerUah);
  if (target <= 0) return 0;
  await ensureWallet(tx, userId);
  const r = await tx.execute(sql`select coalesce(sum(t.amount),0)::int as got from appex_coin_transactions t join appex_coin_wallets w on w.id = t.wallet_id where w.user_id = ${userId} and t.category in ('WELCOME_BONUS','DONATION_BONUS')`);
  const delta = target - (r.rows[0] as { got: number }).got;
  if (delta <= 0) return 0;
  const res = await postLedger(tx, { userId, amount: delta, category: 'DONATION_BONUS', reason: `Donation bonus (total ${target} APC)`, idempotencyKey: `donation:${userId}:${target}`, refType: 'donation' });
  if (!res.duplicate) await notify(tx, userId, 'coins', `+${delta} AppexCoins`, 'Дякуємо за внесок!', '/coins');
  return delta;
}

export async function recordDonation(actor: Actor, input: { playerId?: string | null; userId?: string | null; amount: number; note?: string | null }) {
  if (!Number.isInteger(input.amount) || input.amount <= 0) fail(400, 'invalid_amount');
  const s = await getSettings();
  return db.transaction(async (tx) => {
    let kind: 'PLAYER' | 'SPECTATOR';
    let userId: string | null = null;
    let playerId: string | null = null;
    if (input.playerId) {
      const [p] = await tx.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.id, input.playerId)).for('update');
      if (!p) fail(404, 'player_not_found');
      kind = 'PLAYER'; playerId = p.id; userId = p.userId;
    } else {
      const [u] = await tx.select().from(schema.users).where(eq(schema.users.id, input.userId ?? '')).for('update');
      if (!u) fail(404, 'not_found');
      const [p] = await tx.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.userId, u.id));
      kind = p ? 'PLAYER' : 'SPECTATOR'; userId = u.id; playerId = p?.id ?? null;
    }
    const [d] = await tx.insert(schema.donations).values({ kind, userId: playerId ? null : userId, playerId, amount: input.amount, note: input.note || null, createdById: actor.id }).returning();
    if (playerId) {
      const r = await tx.execute(sql`select coalesce(sum(amount),0)::int as total from donations where player_id = ${playerId}`);
      const total = (r.rows[0] as { total: number }).total;
      await tx.update(schema.playerProfiles).set({ entryFeePaid: total >= s.prizePool.entryFee, entryFeePaidAt: total >= s.prizePool.entryFee ? new Date() : null }).where(eq(schema.playerProfiles.id, playerId));
    }
    const coins = userId ? await syncDonationCoins(tx, userId) : 0; // players without an account yet get coins on approval
    await audit(tx, actor, 'donation.record', kind === 'PLAYER' ? 'player' : 'user', playerId ?? userId, null, { amount: input.amount, kind, coins });
    return { ...d, coins };
  });
}

export async function donationTotals() {
  const r = await db.execute(sql`select kind, coalesce(sum(amount),0)::int as total, count(distinct coalesce(player_id, user_id))::int as people from donations group by kind`);
  const rows = r.rows as { kind: string; total: number; people: number }[];
  const get = (k: string) => rows.find((x) => x.kind === k) ?? { total: 0, people: 0 };
  return { players: get('PLAYER'), spectators: get('SPECTATOR') };
}

export async function donationsByPlayer() {
  const r = await db.execute(sql`select player_id, sum(amount)::int as total from donations where player_id is not null group by player_id`);
  return new Map((r.rows as { player_id: string; total: number }[]).map((x) => [x.player_id, x.total]));
}

export async function spectatorsList() {
  const users = await db.select().from(schema.users).where(eq(schema.users.spectator, true));
  if (!users.length) return [];
  const ids = users.map((u) => u.id);
  const dons = await db.select().from(schema.donations).where(inArray(schema.donations.userId, ids));
  const wallets = await db.select().from(schema.wallets).where(inArray(schema.wallets.userId, ids));
  return users.map((u) => ({ id: u.id, username: u.username, displayName: u.displayName, telegram: u.telegram, status: u.status, createdAt: u.createdAt,
    donated: dons.filter((d) => d.userId === u.id).reduce((a, d) => a + d.amount, 0), balance: wallets.find((w) => w.userId === u.id)?.balance ?? 0 }));
}

/** Public sign-up as a spectator: account works right away; coins arrive once the donation is confirmed. */
export async function registerSpectator(input: { fullName: string; nickname: string; telegram: string; password: string }) {
  const s = await getSettings();
  if (!s.donations.spectatorsEnabled) fail(400, 'spectators_disabled');
  if (!s.registrationOpen) fail(400, 'registration_closed');
  const nick = input.nickname.trim();
  try {
    return await db.transaction(async (tx) => {
      const [taken] = await tx.select({ id: schema.users.id }).from(schema.users).where(eq(sql`lower(${schema.users.username})`, nick.toLowerCase()));
      const [takenP] = await tx.select({ id: schema.playerProfiles.id }).from(schema.playerProfiles).where(eq(sql`lower(${schema.playerProfiles.nickname})`, nick.toLowerCase()));
      if (taken || takenP) fail(409, 'nickname_taken', { nick });
      const [u] = await tx.insert(schema.users).values({
        username: nick, email: `spectator-${crypto.randomUUID().slice(0, 12)}@${NO_EMAIL_DOMAIN}`, passwordHash: await hashPassword(input.password),
        mustChangePassword: false, status: 'ACTIVE', spectator: true, displayName: input.fullName.trim(), telegram: input.telegram,
      }).returning();
      const [role] = await tx.select().from(schema.roles).where(eq(schema.roles.key, 'SPECTATOR'));
      if (role) await tx.insert(schema.userRoles).values({ userId: u.id, roleId: role.id }).onConflictDoNothing();
      await ensureWallet(tx, u.id);
      await notify(tx, u.id, 'registration', 'Вітаємо на трибунах!', `Задонатьте від ${s.donations.spectatorMin} ₴ у банку глядачів, у коментарі — прізвище та ім’я. За кожну гривню — ${s.donations.coinsPerUah} AppexCoins.`, '/coins');
      await audit(tx, { id: u.id, name: nick }, 'spectator.register', 'user', u.id, null, { nickname: nick, fullName: input.fullName, telegram: input.telegram });
      return { userId: u.id, username: nick };
    });
  } catch (e) {
    if (pgCode(e) === '23505') fail(409, 'nickname_taken', { nick });
    throw e;
  }
}

export async function charityTotal(kindFilter = 'SPECTATOR') {
  const r = await db.execute(sql`select coalesce(sum(amount),0)::int as total from donations where kind = ${kindFilter}`);
  return (r.rows[0] as { total: number }).total;
}

