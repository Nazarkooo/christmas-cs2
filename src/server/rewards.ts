// Appexoft Rewards shop: atomic redemption, stock control, approval workflow and refunds.
import { and, eq, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { audit, type Actor } from './audit';
import { fail } from './errors';
import { notify } from './notify';
import { getSettings } from './settings';
import { postLedger } from './wallet';

type Status = (typeof schema.redemptionStatus.enumValues)[number];

// Allowed status transitions for fulfilment.
const FLOW: Record<Status, Status[]> = {
  PENDING: ['APPROVED', 'REJECTED'],
  APPROVED: ['PROCESSING', 'DELIVERED', 'REJECTED'],
  PROCESSING: ['DELIVERED', 'REJECTED'],
  DELIVERED: [],
  REJECTED: [],
};

export async function eligibility(userId: string, reward: typeof schema.rewards.$inferSelect) {
  const reasons: string[] = [];
  const [player] = await db.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.userId, userId));
  if (reward.requiredAchievementKey) {
    const has = player ? await db.select().from(schema.playerAchievements)
      .innerJoin(schema.achievements, eq(schema.achievements.id, schema.playerAchievements.achievementId))
      .where(and(eq(schema.playerAchievements.playerId, player.id), eq(schema.achievements.key, reward.requiredAchievementKey))) : [];
    if (!has.length) reasons.push(`achievement:${reward.requiredAchievementKey}`);
  }
  if (reward.minLevel) {
    const [xp] = player ? await db.select().from(schema.playerXp).where(eq(schema.playerXp.playerId, player.id)) : [];
    if ((xp?.level ?? 1) < reward.minLevel) reasons.push(`level:${reward.minLevel}`);
  }
  if (reward.maxPerUser) {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.rewardRedemptions)
      .where(and(eq(schema.rewardRedemptions.userId, userId), eq(schema.rewardRedemptions.rewardId, reward.id), sql`${schema.rewardRedemptions.status} <> 'REJECTED'`));
    if (n >= reward.maxPerUser) reasons.push(`limit:${reward.maxPerUser}`);
  }
  return reasons;
}

export async function redeemReward(userId: string, rewardId: string) {
  const s = await getSettings();
  if (!s.features.rewards) fail(400, 'rewards_disabled');
  const [reward] = await db.select().from(schema.rewards).where(eq(schema.rewards.id, rewardId));
  if (!reward || !reward.active) fail(404, 'reward_not_found');
  const blockers = await eligibility(userId, reward);
  if (blockers.length) fail(400, 'reward_requirements', { req: blockers.join(', ') });
  return db.transaction(async (tx) => {
    const r = await tx.execute(sql`select price, stock, active, requires_approval from rewards where id = ${rewardId} for update`);
    const row = r.rows[0] as { price: number; stock: number | null; active: boolean; requires_approval: boolean };
    if (!row.active) fail(404, 'reward_not_found');
    if (row.stock !== null && row.stock <= 0) fail(400, 'out_of_stock');
    const [red] = await tx.insert(schema.rewardRedemptions).values({
      rewardId, userId, price: row.price, status: 'PENDING', // every reward is confirmed by the organisers
    }).returning();
    const { tx: ledger } = await postLedger(tx, {
      userId, amount: -row.price, category: 'REWARD_REDEMPTION', reason: `Redeemed: ${reward.nameEn}`,
      idempotencyKey: `redeem:${red.id}`, refType: 'redemption', refId: red.id,
    });
    if (row.stock !== null) await tx.update(schema.rewards).set({ stock: sql`${schema.rewards.stock} - 1` }).where(eq(schema.rewards.id, rewardId));
    await tx.update(schema.rewardRedemptions).set({ transactionId: ledger.id }).where(eq(schema.rewardRedemptions.id, red.id));
    await notify(tx, userId, 'reward', `Redeemed ${reward.nameEn}`, row.requires_approval ? 'Waiting for administrator approval.' : 'Approved — we will deliver it soon.', '/rewards');
    return { ...red, transactionId: ledger.id, balanceAfter: ledger.balanceAfter };
  });
}

export async function setRedemptionStatus(actor: Actor, redemptionId: string, next: Status, note?: string) {
  return db.transaction(async (tx) => {
    const [red] = await tx.select().from(schema.rewardRedemptions).where(eq(schema.rewardRedemptions.id, redemptionId)).for('update');
    if (!red) fail(404, 'not_found');
    if (!FLOW[red.status].includes(next)) fail(400, 'invalid_transition', { from: red.status, to: next });
    if (next === 'REJECTED' && !note?.trim()) fail(400, 'reason_required');
    let refundId: string | null = null;
    if (next === 'REJECTED') {
      refundId = (await postLedger(tx, {
        userId: red.userId, amount: red.price, category: 'REWARD_REFUND', reason: `Redemption rejected: ${note}`,
        idempotencyKey: `redeem-refund:${red.id}`, refType: 'redemption', refId: red.id, actorId: actor.id,
      })).tx.id;
      await tx.update(schema.rewards).set({ stock: sql`case when ${schema.rewards.stock} is null then null else ${schema.rewards.stock} + 1 end` }).where(eq(schema.rewards.id, red.rewardId));
    }
    await tx.update(schema.rewardRedemptions).set({ status: next, note: note || red.note, handledById: actor.id, refundTransactionId: refundId ?? red.refundTransactionId, updatedAt: new Date() })
      .where(eq(schema.rewardRedemptions.id, red.id));
    const [reward] = await tx.select().from(schema.rewards).where(eq(schema.rewards.id, red.rewardId));
    const labels: Record<Status, string> = { PENDING: 'pending', APPROVED: 'approved', REJECTED: 'rejected (coins refunded)', PROCESSING: 'being prepared', DELIVERED: 'delivered' };
    await notify(tx, red.userId, 'reward', `${reward.nameEn}: ${labels[next]}`, note || '', '/rewards');
    await audit(tx, actor, 'reward.redemption_status', 'redemption', red.id, { status: red.status }, { status: next }, note);
  });
}

export type RewardInput = {
  slug: string; nameEn: string; nameUk: string; descEn: string; descUk: string; price: number; stock: number | null; imageUrl: string | null;
  category: string; requiresApproval: boolean; christmasExclusive: boolean; requiredAchievementKey: string | null; minLevel: number | null;
  maxPerUser: number | null; active: boolean; sortOrder: number;
};

export async function upsertReward(actor: Actor, id: string | null, input: RewardInput) {
  return db.transaction(async (tx) => {
    if (id) {
      const [before] = await tx.select().from(schema.rewards).where(eq(schema.rewards.id, id));
      if (!before) fail(404, 'reward_not_found');
      const [after] = await tx.update(schema.rewards).set(input).where(eq(schema.rewards.id, id)).returning();
      await audit(tx, actor, 'reward.update', 'reward', id, before, after);
      return after;
    }
    const [row] = await tx.insert(schema.rewards).values(input).returning();
    await audit(tx, actor, 'reward.create', 'reward', row.id, null, row);
    return row;
  });
}
