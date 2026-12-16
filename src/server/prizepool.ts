// Prize pool: entry donations go to a monobank jar; the site shows progress and the split.
// Source of the collected sum:
//  - MONOBANK_TOKEN set → the jar balance from monobank's personal API (GET /personal/client-info,
//    header X-Token; jars[].balance / goal in kopecks; at most 1 request per 60 s, so it is cached).
//  - otherwise → players marked "fee paid" in the admin × entry fee + extra.
import { and, eq, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { audit, type Actor } from './audit';
import { fail } from './errors';
import { getSettings } from './settings';
import { getCurrentTournament } from './tournament/current';

export type PrizeShare = { key: 'first' | 'second' | 'third' | 'mvp'; pct: number; amount: number; atGoal: number };
export type PrizePool = {
  enabled: boolean; jarUrl: string; entryFee: number; goal: number; collected: number; paidPlayers: number; maxPlayers: number;
  source: 'monobank' | 'manual'; updatedAt: string | null; shares: PrizeShare[];
};

const CACHE_KEY = 'monobank_jar_cache';
const CACHE_MS = 90_000;

function jarSendId(url: string) { return url.match(/jar\/([A-Za-z0-9]+)/)?.[1] ?? null; }

async function monobankJar(jarUrl: string): Promise<{ balance: number; goal: number; at: string } | null> {
  const token = process.env.MONOBANK_TOKEN;
  if (!token) return null;
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, CACHE_KEY));
  const cached = row?.value as { balance: number; goal: number; at: string; url: string } | undefined;
  if (cached && cached.url === jarUrl && Date.now() - Date.parse(cached.at) < CACHE_MS) return cached;
  try {
    const res = await fetch('https://api.monobank.ua/personal/client-info', { headers: { 'X-Token': token }, cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!res.ok) return cached ?? null; // 429 = too often → keep the last known value
    const info = (await res.json()) as { jars?: { id: string; sendId: string; title: string; balance: number; goal?: number | null; currencyCode: number }[] };
    const send = jarSendId(jarUrl);
    const jar = info.jars?.find((j) => send && j.sendId?.endsWith(send)) ?? (info.jars?.length === 1 ? info.jars[0] : undefined);
    if (!jar) return cached ?? null;
    const value = { balance: Math.floor(jar.balance / 100), goal: Math.floor((jar.goal ?? 0) / 100), at: new Date().toISOString(), url: jarUrl };
    await db.insert(schema.settings).values({ key: CACHE_KEY, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
    return value;
  } catch { return cached ?? null; }
}

export function splitPool(collected: number, goal: number, split: { first: number; second: number; third: number; mvp: number }): PrizeShare[] {
  const keys = ['first', 'second', 'third', 'mvp'] as const;
  const total = keys.reduce((a, k) => a + split[k], 0) || 1;
  return keys.map((k) => ({ key: k, pct: Math.round((split[k] / total) * 1000) / 10, amount: Math.floor((collected * split[k]) / total), atGoal: Math.floor((goal * split[k]) / total) }));
}

export async function getPrizePool(): Promise<PrizePool> {
  const s = await getSettings();
  const cfg = s.prizePool;
  const t = await getCurrentTournament();
  const maxPlayers = (t?.settings.teamCount ?? 6) * (t?.settings.teamSize ?? s.teamSize);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.playerProfiles).where(eq(schema.playerProfiles.entryFeePaid, true));
  const mono = cfg.jarUrl ? await monobankJar(cfg.jarUrl) : null;
  const goal = cfg.goal || mono?.goal || cfg.entryFee * maxPlayers;
  const collected = mono ? mono.balance : n * cfg.entryFee + cfg.extra;
  return { enabled: cfg.enabled, jarUrl: cfg.jarUrl, entryFee: cfg.entryFee, goal, collected, paidPlayers: n, maxPlayers,
    source: mono ? 'monobank' : 'manual', updatedAt: mono?.at ?? null, shares: splitPool(collected, goal, cfg.split) };
}

export async function setEntryFeePaid(actor: Actor, playerId: string, paid: boolean) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.id, playerId)).for('update');
    if (!before) fail(404, 'player_not_found');
    const [after] = await tx.update(schema.playerProfiles).set({ entryFeePaid: paid, entryFeePaidAt: paid ? new Date() : null })
      .where(and(eq(schema.playerProfiles.id, playerId))).returning();
    await audit(tx, actor, paid ? 'player.fee_paid' : 'player.fee_unpaid', 'player', playerId, { entryFeePaid: before.entryFeePaid }, { entryFeePaid: after.entryFeePaid });
  });
}
