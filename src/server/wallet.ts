import { eq, sql } from 'drizzle-orm';
import { schema, type Tx } from '@/db';
import { fail } from './errors';

type Category = (typeof schema.txCategory.enumValues)[number];
export type LedgerEntry = {
  userId: string; amount: number; category: Category; reason: string; idempotencyKey: string;
  refType?: string; refId?: string; actorId?: string | null;
};

const REFUNDS: Category[] = ['PREDICTION_REFUND', 'REWARD_REFUND'];

export async function ensureWallet(tx: Tx, userId: string) {
  await tx.insert(schema.wallets).values({ userId }).onConflictDoNothing({ target: schema.wallets.userId });
  const [w] = await tx.select().from(schema.wallets).where(eq(schema.wallets.userId, userId));
  return w;
}

// The only way coins move. Must run inside a DB transaction: locks the wallet row, rejects overdrafts,
// writes the immutable ledger row and the new balance together. Idempotent per idempotencyKey.
export async function postLedger(tx: Tx, e: LedgerEntry) {
  if (!Number.isInteger(e.amount) || e.amount === 0) fail(400, 'invalid_amount');
  const [existing] = await tx.select().from(schema.transactions).where(eq(schema.transactions.idempotencyKey, e.idempotencyKey));
  if (existing) return { tx: existing, duplicate: true };

  const rows = await tx.execute(sql`select id, balance from appex_coin_wallets where user_id = ${e.userId} for update`);
  const wallet = rows.rows[0] as { id: string; balance: number } | undefined;
  if (!wallet) fail(404, 'wallet_not_found');
  const next = wallet!.balance + e.amount;
  if (next < 0) fail(400, 'insufficient_balance');

  const isRefund = REFUNDS.includes(e.category);
  await tx.update(schema.wallets).set({
    balance: next,
    totalEarned: e.amount > 0 && !isRefund ? sql`${schema.wallets.totalEarned} + ${e.amount}` : schema.wallets.totalEarned,
    totalSpent: e.amount < 0 ? sql`${schema.wallets.totalSpent} + ${-e.amount}` : isRefund ? sql`${schema.wallets.totalSpent} - ${e.amount}` : schema.wallets.totalSpent,
    updatedAt: new Date(),
  }).where(eq(schema.wallets.id, wallet!.id));
  const [row] = await tx.insert(schema.transactions).values({
    walletId: wallet!.id, amount: e.amount, balanceAfter: next, category: e.category, reason: e.reason,
    idempotencyKey: e.idempotencyKey, refType: e.refType || null, refId: e.refId || null, actorId: e.actorId || null,
  }).returning();
  return { tx: row, duplicate: false };
}

export async function grantWelcomeBonus(tx: Tx, userId: string, amount: number) {
  await ensureWallet(tx, userId);
  if (amount <= 0) return null;
  return postLedger(tx, { userId, amount, category: 'WELCOME_BONUS', reason: 'Welcome bonus', idempotencyKey: `welcome:${userId}` });
}
