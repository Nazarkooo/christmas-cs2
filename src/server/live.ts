// Live score for in-play betting.
// FastCup renders the live score only in the browser (the page HTML has no score), so the score reaches us
// through a relay: an organiser opens the public FastCup match page and starts the Appexoft relay bookmark;
// the tab reads the score from the page and sends it here on every change (and every ~10 s as a heartbeat).
// If the relay stops, the score goes stale and live bets pause by themselves. Organisers can also set it by hand.
import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db, schema, type Tx } from '@/db';
import type { LiveState } from '@/db/schema';
import { audit, type Actor } from './audit';
import { fail } from './errors';
import { sideScore, type RosterPlayer } from './fastcup/match-players';
import { parseMatchId } from './fastcup/parse';

// ---------- relay token (HMAC of the match id with a server-only secret kept in settings) ----------
async function relaySecret() {
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, 'live_relay_secret'));
  if (row) return String((row.value as { s: string }).s);
  const s = crypto.randomBytes(32).toString('hex');
  await db.insert(schema.settings).values({ key: 'live_relay_secret', value: { s } }).onConflictDoNothing();
  const [again] = await db.select().from(schema.settings).where(eq(schema.settings.key, 'live_relay_secret'));
  return String((again!.value as { s: string }).s);
}
export async function relayToken(matchId: string) {
  return crypto.createHmac('sha256', await relaySecret()).update(`live:${matchId}`).digest('hex').slice(0, 32);
}

async function roster(teamId: string): Promise<RosterPlayer[]> {
  const rows = await db.select({ p: schema.playerProfiles }).from(schema.teamMembers)
    .innerJoin(schema.playerProfiles, eq(schema.playerProfiles.id, schema.teamMembers.playerId))
    .where(and(eq(schema.teamMembers.teamId, teamId), eq(schema.teamMembers.active, true)));
  return rows.map(({ p }) => ({ id: p.id, nickname: p.nickname, fullName: p.fullName, fastcupIds: p.fastcupIds }));
}

export type RelayPayload = {
  url: string;
  tiles: { name: string | null; left: number | null; right: number | null; live: boolean }[];
  big: { left: number; right: number } | null;
  status: string;
  left: { nick: string; profileId: string | null }[];
  right: { nick: string; profileId: string | null }[];
};

/** Turns what the FastCup page shows into map scores (FastCup's left/right orientation). */
export function mapsFromRelay(p: RelayPayload, bo: number): { top: number; bot: number; finished: boolean; name: string | null }[] {
  const matchOver = /заверш|finished|ended|завер/i.test(p.status);
  const scored = p.tiles.filter((t) => t.left != null && t.right != null);
  let maps = scored.map((t) => ({ top: t.left!, bot: t.right!, finished: !t.live, name: t.name }));
  if (!maps.length) {
    if (!p.big) return [];
    maps = [{ top: p.big.left, bot: p.big.right, finished: matchOver, name: p.tiles[0]?.name ?? null }];
  }
  // The map being played is the one with a running timer; if none runs (pause, half-time), keep the last one live
  // unless the page says the match is over or the score is a valid final score.
  if (!matchOver && maps.every((m) => m.finished)) {
    const last = maps[maps.length - 1];
    const hi = Math.max(last.top, last.bot), lo = Math.min(last.top, last.bot);
    const final = (hi === 13 && lo <= 11) || (hi > 13 && (hi - 13) % 3 === 0 && lo >= hi - 4 && lo <= hi - 2);
    if (!final) last.finished = false;
  }
  return maps.slice(0, bo);
}

/** Accepts a relay update for a match. Returns the score as stored (team A first). */
export async function acceptRelay(matchId: string, token: string, p: RelayPayload) {
  const expected = await relayToken(matchId);
  if (token.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected))) fail(403, 'forbidden');
  const [m] = await db.select().from(schema.matches).where(eq(schema.matches.id, matchId));
  if (!m) fail(404, 'match_not_found');
  if (!m!.teamAId || !m!.teamBId) fail(400, 'teams_missing');
  if (m!.status === 'COMPLETED' || m!.status === 'CANCELLED') return { ok: false, reason: 'match_closed' };
  const raw = mapsFromRelay(p, m!.bo);
  const [rA, rB] = await Promise.all([roster(m!.teamAId!), roster(m!.teamBId!)]);
  const straight = sideScore(p.left, rA) + sideScore(p.right, rB);
  const crossed = sideScore(p.left, rB) + sideScore(p.right, rA);
  const flip = crossed > straight;
  const maps: LiveState['maps'] = raw.map((r) => ({ a: flip ? r.bot : r.top, b: flip ? r.top : r.bot, finished: r.finished, name: r.name }));
  const now = new Date().toISOString();
  const prev = m!.live;
  const changed = !prev || JSON.stringify(prev.maps.map((x) => [x.a, x.b, x.finished])) !== JSON.stringify(maps.map((x) => [x.a, x.b, x.finished]));
  const next: LiveState = {
    ...(prev ?? { paused: false }),
    url: p.url && parseMatchId(p.url) ? p.url : prev?.url ?? null,
    maps: maps.length ? maps : prev?.maps ?? [{ a: 0, b: 0, finished: false }],
    source: 'FASTCUP', fetchedAt: now, updatedAt: changed ? now : prev?.updatedAt ?? now, error: null,
  };
  await db.update(schema.matches).set({
    live: next, updatedAt: new Date(),
    ...(m!.status !== 'LIVE' ? { status: 'LIVE' as const, startedAt: m!.startedAt ?? new Date(), predictionsOpen: false } : {}),
  }).where(eq(schema.matches.id, matchId));
  return { ok: true, flipped: flip, maps: next.maps, matched: Math.max(straight, crossed) };
}

// ---------- organiser controls ----------
async function lockLive(tx: Tx, matchId: string) {
  const [m] = await tx.select().from(schema.matches).where(eq(schema.matches.id, matchId)).for('update');
  if (!m) fail(404, 'match_not_found');
  if (!m.teamAId || !m.teamBId) fail(400, 'teams_missing');
  if (m.status === 'COMPLETED' || m.status === 'CANCELLED') fail(400, 'match_closed');
  return m;
}

const blank = (): LiveState => ({ url: null, maps: [{ a: 0, b: 0, finished: false }], source: 'ADMIN', updatedAt: new Date().toISOString(), fetchedAt: null, error: null });

/** Organiser: set the FastCup link shown to viewers, start the match live, pause/resume live bets. */
export async function configureLive(actor: Actor, matchId: string, input: { url?: string | null; paused?: boolean }) {
  if (input.url && !parseMatchId(input.url)) fail(400, 'fastcup_url_invalid');
  await db.transaction(async (tx) => {
    const m = await lockLive(tx, matchId);
    const next: LiveState = { ...(m.live ?? blank()) };
    if (input.url !== undefined) next.url = input.url || null;
    if (input.paused !== undefined) next.paused = input.paused;
    await tx.update(schema.matches).set({ live: next, status: 'LIVE', startedAt: m.startedAt ?? new Date(), predictionsOpen: false, updatedAt: new Date() }).where(eq(schema.matches.id, matchId));
    await audit(tx, actor, 'match.live', 'match', matchId, m.live, next);
  });
}

/** Organiser: set the score by hand (when no relay is running). */
export async function setLiveScore(actor: Actor, matchId: string, input: { mapIndex: number; a: number; b: number; finished: boolean }) {
  await db.transaction(async (tx) => {
    const m = await lockLive(tx, matchId);
    const next: LiveState = { ...(m.live ?? blank()) };
    const maps = [...next.maps];
    while (maps.length <= input.mapIndex) maps.push({ a: 0, b: 0, finished: false });
    maps[input.mapIndex] = { ...maps[input.mapIndex], a: input.a, b: input.b, finished: input.finished };
    if (input.finished && input.mapIndex + 1 >= maps.length) {
      const need = Math.floor(m.bo / 2) + 1;
      const wa = maps.filter((x) => x.finished && x.a > x.b).length, wb = maps.filter((x) => x.finished && x.b > x.a).length;
      if (wa < need && wb < need) maps.push({ a: 0, b: 0, finished: false });
    }
    next.maps = maps; next.source = 'ADMIN'; next.updatedAt = new Date().toISOString();
    await tx.update(schema.matches).set({ live: next, status: 'LIVE', startedAt: m.startedAt ?? new Date(), predictionsOpen: false, updatedAt: new Date() }).where(eq(schema.matches.id, matchId));
    await audit(tx, actor, 'match.live_score', 'match', matchId, m.live, next);
  });
}
