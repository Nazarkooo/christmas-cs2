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
import { donationTotals } from './donations';

export type PrizeShare = { key: 'first' | 'second' | 'third' | 'mvp'; pct: number; amount: number; atGoal: number };
export type PrizePool = {
  enabled: boolean; jarUrl: string; entryFee: number; goal: number; collected: number; paidPlayers: number; maxPlayers: number;
  source: 'monobank' | 'manual'; updatedAt: string | null; shares: PrizeShare[];
  coinsPerUah: number; spectatorMin: number; spectatorsEnabled: boolean;
  charity: { name: string; jarUrl: string; collected: number; goal: number; donors: number; source: 'monobank' | 'manual' };
};

const CACHE_KEY = 'monobank_jars_cache';
const CACHE_MS = 90_000;
type JarRow = { sendId: string; balance: number; goal: number };

function jarSendId(url: string) { return url.match(/jar\/([A-Za-z0-9]+)/)?.[1] ?? null; }

/** All jars of the token's owner (one client-info call covers both the prize and the charity jar). */
async function monobankJars(): Promise<{ at: string; jars: JarRow[] } | null> {
  const token = process.env.MONOBANK_TOKEN;
  if (!token) return null;
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, CACHE_KEY));
  const cached = row?.value as { at: string; jars: JarRow[] } | undefined;
  if (cached && Date.now() - Date.parse(cached.at) < CACHE_MS) return cached;
  try {
    const res = await fetch('https://api.monobank.ua/personal/client-info', { headers: { 'X-Token': token }, cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!res.ok) return cached ?? null; // 429 = too often → keep the last known values
    const info = (await res.json()) as { jars?: { sendId: string; balance: number; goal?: number | null }[] };
    const value = { at: new Date().toISOString(), jars: (info.jars ?? []).map((j) => ({ sendId: j.sendId, balance: Math.floor(j.balance / 100), goal: Math.floor((j.goal ?? 0) / 100) })) };
    await db.insert(schema.settings).values({ key: CACHE_KEY, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
    return value;
  } catch { return cached ?? null; }
}

function pickJar(all: { jars: JarRow[] } | null, url: string, onlyIfSingle: boolean): JarRow | null {
  if (!all || !url) return null;
  const send = jarSendId(url);
  return all.jars.find((j) => send && j.sendId?.endsWith(send)) ?? (onlyIfSingle && all.jars.length === 1 ? all.jars[0] : null);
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
  const totals = await donationTotals();
  const all = cfg.jarUrl || cfg.charityJarUrl ? await monobankJars() : null;
  const prizeJar = pickJar(all, cfg.jarUrl, !cfg.charityJarUrl);
  const charityJar = pickJar(all, cfg.charityJarUrl, false);
  const goal = cfg.goal || prizeJar?.goal || cfg.entryFee * maxPlayers;
  // One shared jar (no separate charity jar): the jar holds players' and spectators' money together,
  // so the spectators' donations recorded by organisers are taken out of the prize pool.
  const sharedJar = !!prizeJar && !cfg.charityJarUrl;
  const collected = prizeJar ? Math.max(0, prizeJar.balance - (sharedJar ? totals.spectators.total : 0)) : totals.players.total + cfg.extra;
  return { enabled: cfg.enabled, jarUrl: cfg.jarUrl, entryFee: cfg.entryFee, goal, collected, paidPlayers: n, maxPlayers,
    source: prizeJar ? 'monobank' : 'manual', updatedAt: all?.at ?? null, shares: splitPool(collected, goal, cfg.split),
    coinsPerUah: s.donations.coinsPerUah, spectatorMin: s.donations.spectatorMin, spectatorsEnabled: s.donations.spectatorsEnabled,
    charity: { name: cfg.charityName, jarUrl: cfg.charityJarUrl, collected: charityJar ? charityJar.balance : totals.spectators.total, goal: cfg.charityGoal || charityJar?.goal || 5000, donors: totals.spectators.people, source: charityJar ? 'monobank' : 'manual' } };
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
