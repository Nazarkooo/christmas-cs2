// End-to-end business workflows against a real PostgreSQL database (TEST_DATABASE_URL).
import { readFileSync } from 'node:fs';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { donationTotals, recordDonation, registerSpectator } from '@/server/donations';

const TEST_DB = process.env.TEST_DATABASE_URL || 'postgres://postgres@127.0.0.1:5432/appex_test';
process.env.DATABASE_URL = TEST_DB;
process.env.STEAM_API_KEY = '';
process.env.DISABLE_RATE_LIMIT = '1';

const { db, getPool, schema } = await import('@/db');
const { migrate } = await import('drizzle-orm/node-postgres/migrator');
const { drizzle } = await import('drizzle-orm/node-postgres');
const { seed } = await import('@/server/seed');
const reg = await import('@/server/registration');
const engine = await import('@/server/tournament/engine');
const ingest = await import('@/server/stats/ingest');
const preds = await import('@/server/predictions');
const rewards = await import('@/server/rewards');
const { login, consumeAuthToken, loadUserContext } = await import('@/server/auth/core');
const { saveSettings, getSettings: readSettings } = await import('@/server/settings');
const { loadTournamentData } = await import('@/server/tournament/data');
const { requireCurrentTournament } = await import('@/server/tournament/current');

const admin = { id: null as string | null, name: 'test-admin' };
let n = 0;
const person = (team: string) => {
  n++;
  return { fullName: `Player Number${n}`, email: `p${n}@appexoft.com`, nickname: `${team}_p${n}`, steamUrl: `https://steamcommunity.com/profiles/765611980000${String(10000 + n)}`, discord: `player${n}`, telegram: `tg_player${n}` };
};
const teamNames = ['Frostbite', 'Snowfall', 'Reindeer', 'Nutcracker'];
const teamIds: string[] = [];

beforeAll(async () => {
  const pool = getPool();
  await pool.query('drop schema public cascade; create schema public;');
  await pool.query('drop schema if exists drizzle cascade');
  await migrate(drizzle(pool), { migrationsFolder: './drizzle' });
  await seed();
  // A fresh install starts with registration closed; the organiser opens it.
  expect((await readSettings()).registrationOpen).toBe(false);
  await saveSettings(db, { registrationOpen: true });
  const [u] = await db.insert(schema.users).values({ username: 'root', email: 'root@appexoft.com', status: 'ACTIVE' }).returning();
  admin.id = u.id;
  await db.update(schema.tournaments).set({ format: 'SWISS_PLAYOFFS', settings: { teamCount: 4, teamSize: 5, swissRounds: 2, swissWinsToQualify: 2, swissLossesToEliminate: 2, qualificationSlots: 2, groupBo: 1, decidingBo: 1, playoffBo: 1, finalBo: 3, thirdPlaceMatch: false, mapPool: ['Mirage'] } });
});
afterAll(async () => { await getPool().end(); });

describe('registration and accounts', () => {
  it('solo registration goes to manual review when Steam cannot be verified (no fake data)', async () => {
    const r = await reg.registerSolo({ ...person('solo'), joinFreeAgents: true, avatarUrl: null });
    expect(r.steam.status).toBe('PENDING_MANUAL_REVIEW');
    await expect(reg.approveRegistration(admin, r.registrationId)).rejects.toMatchObject({ code: 'steam_not_verified' });
  });

  it('rejects duplicate Steam accounts', async () => {
    const p = person('dup');
    await reg.registerSolo({ ...p, joinFreeAgents: false, avatarUrl: null });
    await expect(reg.registerSolo({ ...person('dup2'), steamUrl: p.steamUrl, joinFreeAgents: false, avatarUrl: null })).rejects.toMatchObject({ code: 'steam_already_registered' });
  });

  it('registers teams, approves, and turns entry donations into AppexCoins (×2 per hryvnia)', async () => {
    for (const name of teamNames) {
      const players = Array.from({ length: 5 }, () => person(name.slice(0, 4)));
      const r = await reg.registerTeam({ teamName: name, tag: name.slice(0, 3).toUpperCase(), logoUrl: null, captainIndex: 0, players });
      expect(r.players).toHaveLength(5);
      teamIds.push(r.teamId);
      const members = await db.select().from(schema.teamMembers).where(eq(schema.teamMembers.teamId, r.teamId));
      for (const m of members) await reg.manualSteamDecision(admin, m.playerId, 'VERIFIED', 'Screenshot checked: 900 h', 900);
      // First player donates before approval (coins wait for the account), the rest after.
      await recordDonation(admin, { playerId: members[0].playerId, amount: 500 });
      const accounts = await reg.approveRegistration(admin, r.registrationId);
      expect(accounts).toHaveLength(5);
      for (const m of members.slice(1)) await recordDonation(admin, { playerId: m.playerId, amount: 500 });
      expect(accounts[0].activationLink).toMatch(/\/activate\//);
    }
    await expect(reg.registerTeam({ teamName: 'frostbite', tag: 'FRB', logoUrl: null, captainIndex: 0, players: Array.from({ length: 5 }, () => person('x')) }))
      .rejects.toMatchObject({ code: 'team_name_taken' });
    const wallets = await db.select().from(schema.wallets);
    expect(wallets).toHaveLength(20);
    expect(wallets.every((w) => w.balance === 1000)).toBe(true);
    const bonuses = await db.select().from(schema.transactions).where(eq(schema.transactions.category, 'DONATION_BONUS'));
    expect(bonuses).toHaveLength(20);
    // A bigger donation tops up to ×2 of the total; repeating the sync pays nothing twice.
    const m0 = (await db.select().from(schema.teamMembers).where(eq(schema.teamMembers.teamId, teamIds[3])))[4];
    const extra = await recordDonation(admin, { playerId: m0.playerId, amount: 500 });
    expect(extra.coins).toBe(1000);
    const [p0] = await db.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.id, m0.playerId));
    const [w0] = await db.select().from(schema.wallets).where(eq(schema.wallets.userId, p0.userId!));
    expect(w0.balance).toBe(2000);
    // Spectator: account right away, coins after the donation; money counts as charity, not prize pool.
    const fan = await registerSpectator({ fullName: 'Олена Глядачка', nickname: 'fan_olena', telegram: "tg_fan_demo", password: 'CheerLoud123' });
    await expect(registerSpectator({ fullName: 'Інша', nickname: 'FAN_OLENA', telegram: "tg_fan_demo", password: 'CheerLoud123' })).rejects.toMatchObject({ code: 'nickname_taken' });
    const d = await recordDonation(admin, { userId: fan.userId, amount: 250 });
    expect(d.kind).toBe('SPECTATOR');
    expect(d.coins).toBe(500);
    const totals = await donationTotals();
    expect(totals.spectators.total).toBe(250);
    expect(totals.players.total).toBe(20 * 500 + 500);
    const u = await login('fan_olena', 'CheerLoud123');
    expect(u.id).toBe(fan.userId);
  });

  it('activation sets a password and allows login', async () => {
    const [p] = await db.select().from(schema.playerProfiles).where(sql`${schema.playerProfiles.userId} is not null`).limit(1);
    const { issueAuthToken } = await import('@/server/auth/core');
    const token = await db.transaction((tx) => issueAuthToken(tx, p.userId!, 'ACTIVATION'));
    await expect(consumeAuthToken(token, 'short')).rejects.toMatchObject({ code: 'weak_password' });
    await consumeAuthToken(token, 'SnowyPass123');
    await expect(consumeAuthToken(token, 'SnowyPass123')).rejects.toMatchObject({ code: 'invalid_token' });
    const u = await login(p.email, 'SnowyPass123');
    const ctx = await loadUserContext(u.id);
    expect(ctx!.roles).toContain('PLAYER');
    expect(ctx!.permissions.has('admin.access')).toBe(false);
  });
});

describe('economy safety', () => {
  it('the ledger is immutable and balances can never go negative', async () => {
    const [tx] = await db.select().from(schema.transactions).limit(1);
    await expect(db.execute(sql`update appex_coin_transactions set amount = 999 where id = ${tx.id}`)).rejects.toThrow();
    await expect(db.execute(sql`delete from appex_coin_transactions where id = ${tx.id}`)).rejects.toThrow();
    await expect(db.execute(sql`update appex_coin_wallets set balance = balance + 5 where id = ${tx.walletId}`)).rejects.toThrow();
  });
});

describe('tournament, predictions and settlement', () => {
  let matchIds: string[] = [];
  const t = () => requireCurrentTournament();

  it('starts Swiss and generates round 1 by seed', async () => {
    await engine.setSeeds(admin, teamIds);
    await engine.startTournament(admin);
    const preview = await engine.previewSwissRound((await t()).id);
    expect(preview.round).toBe(1);
    expect(preview.pairings.map((p) => [p.teamA, p.teamB])).toEqual([[teamIds[0], teamIds[2]], [teamIds[1], teamIds[3]]]);
    await engine.confirmSwissRound(admin, (await t()).id, 1, preview.pairings.map((p) => ({ ...p, scheduledAt: new Date(Date.now() + 3600e3) })));
    const data = await loadTournamentData((await t()).id);
    matchIds = data.matches.map((m) => m.id);
    expect(matchIds).toHaveLength(2);
  });

  it('places predictions atomically, rejects duplicates and double spending', async () => {
    const tid = (await t()).id;
    const users = await db.select().from(schema.users).where(sql`email like 'p%@appexoft.com'`).orderBy(schema.users.username);
    const u1 = users[0].id;
    const data = await loadTournamentData(tid);
    const forms = preds.buildTeamForms(data);
    const { getSettings } = await import('@/server/settings');
    const mk = preds.marketsFor(data, forms, data.matches[0], await getSettings())!;
    expect(mk.open).toBe(true);
    expect(mk.winner[0].odds).toBeGreaterThan(1);
    await expect(preds.placePrediction(u1, tid, { matchId: matchIds[0], market: 'MATCH_WINNER', selection: teamIds[0], stake: 200, expectedOdds: 9.99 }))
      .rejects.toMatchObject({ code: 'odds_changed' });
    const p = await preds.placePrediction(u1, tid, { matchId: matchIds[0], market: 'MATCH_WINNER', selection: teamIds[0], stake: 200 });
    expect(p.potentialPayout).toBe(Math.floor(200 * Number(p.odds)));
    await expect(preds.placePrediction(u1, tid, { matchId: matchIds[0], market: 'MATCH_WINNER', selection: teamIds[2], stake: 50 })).rejects.toMatchObject({ code: 'duplicate_prediction' });
    // Concurrent stakes that together exceed the balance: exactly the affordable ones succeed.
    await saveSettings(db, { maxStake: 1000 });
    const u2 = users[1].id;
    const attempts = await Promise.allSettled([
      preds.placePrediction(u2, tid, { matchId: matchIds[0], market: 'MATCH_WINNER', selection: teamIds[2], stake: 700 }),
      preds.placePrediction(u2, tid, { matchId: matchIds[1], market: 'MATCH_WINNER', selection: teamIds[1], stake: 700 }),
    ]);
    expect(attempts.filter((a) => a.status === 'fulfilled')).toHaveLength(1);
    const [w2] = await db.select().from(schema.wallets).where(eq(schema.wallets.userId, u2));
    expect(w2.balance).toBe(300);
    await preds.placePrediction(users[2].id, tid, { matchId: null, market: 'CHAMPION', selection: teamIds[0], stake: 100 });
  });

  it('locks predictions when the match starts', async () => {
    const tid = (await t()).id;
    await engine.updateMatch(admin, matchIds[1], { status: 'LIVE' });
    const users = await db.select().from(schema.users).where(sql`email like 'p%@appexoft.com'`).orderBy(schema.users.username);
    await expect(preds.placePrediction(users[5].id, tid, { matchId: matchIds[1], market: 'MATCH_WINNER', selection: teamIds[1], stake: 50 })).rejects.toMatchObject({ code: 'market_closed' });
  });

  it('takes live bets on the live score, closes at 2 rounds to win and reopens when level', async () => {
    const tid = (await t()).id;
    const live = await import('@/server/live');
    const { mapLocked } = await import('@/server/live-core');
    expect([mapLocked(10, 8, 2), mapLocked(11, 9, 2), mapLocked(11, 11, 2), mapLocked(12, 11, 2), mapLocked(12, 12, 2), mapLocked(13, 12, 2), mapLocked(14, 12, 2), mapLocked(14, 14, 2)])
      .toEqual([false, true, false, true, false, false, true, false]);
    const users = await db.select().from(schema.users).where(sql`email like 'p%@appexoft.com'`).orderBy(schema.users.username);
    const u = users[5].id;
    const [m] = await db.select().from(schema.matches).where(eq(schema.matches.id, matchIds[1]));
    const quote = async () => { const data = await loadTournamentData(tid); return preds.marketsFor(data, preds.buildTeamForms(data), data.matches.find((x) => x.id === m.id)!, await readSettings())!; };
    await live.setLiveScore(admin, m.id, { mapIndex: 0, a: 0, b: 0, finished: false });
    const start = await quote();
    await live.setLiveScore(admin, m.id, { mapIndex: 0, a: 8, b: 2, finished: false });
    const ahead = await quote();
    expect(ahead.live?.reason).toBe('ok');
    expect(ahead.winnerOpen).toBe(true);
    expect(ahead.winner[0].odds).toBeLessThan(start.winner[0].odds); // A leads 8:2 → A is shorter
    const bet = await preds.placePrediction(u, tid, { matchId: m.id, market: 'MATCH_WINNER', selection: m.teamBId!, stake: 50, expectedOdds: ahead.winner[1].odds });
    expect(bet.live).toBe(true);
    await live.setLiveScore(admin, m.id, { mapIndex: 0, a: 11, b: 9, finished: false });
    await expect(preds.placePrediction(users[6].id, tid, { matchId: m.id, market: 'MATCH_WINNER', selection: m.teamAId!, stake: 50 })).rejects.toMatchObject({ code: 'market_closed' });
    await live.setLiveScore(admin, m.id, { mapIndex: 0, a: 11, b: 11, finished: false });
    expect((await quote()).winnerOpen).toBe(true);
    await live.configureLive(admin, m.id, { paused: true });
    expect((await quote()).winnerOpen).toBe(false);
    await live.configureLive(admin, m.id, { paused: false });
    // FastCup relay: wrong token refused; sides recognised by nickname (FastCup's left side is our team B here).
    const nicks = async (teamId: string) => (await db.select({ n: schema.playerProfiles.nickname }).from(schema.teamMembers).innerJoin(schema.playerProfiles, eq(schema.playerProfiles.id, schema.teamMembers.playerId)).where(eq(schema.teamMembers.teamId, teamId))).map((r) => ({ nick: r.n, profileId: null }));
    const payload = { url: 'https://fastcup.net/cs2/matches/123', tiles: [{ name: 'Mirage', left: 9, right: 4, live: true }], big: { left: 9, right: 4 }, status: '1-а мапа, Друга половина', left: await nicks(m.teamBId!), right: await nicks(m.teamAId!) };
    await expect(live.acceptRelay(m.id, 'x'.repeat(32), payload)).rejects.toMatchObject({ code: 'forbidden' });
    const relayed = await live.acceptRelay(m.id, await live.relayToken(m.id), payload);
    expect(relayed).toMatchObject({ ok: true, flipped: true });
    const after = await quote();
    expect([after.live?.a, after.live?.b, after.live?.source]).toEqual([4, 9, 'FASTCUP']);
    expect(live.mapsFromRelay({ ...payload, tiles: [{ name: 'Mirage', left: 13, right: 7, live: false }, { name: 'Dust II', left: null, right: null, live: false }] }, 3)).toEqual([{ top: 13, bot: 7, finished: true, name: 'Mirage' }]);
    expect(live.mapsFromRelay({ ...payload, tiles: [{ name: 'Mirage', left: 8, right: 7, live: false }] }, 3)[0].finished).toBe(false); // paused mid-map
    // Exact score and fun props stay closed in play.
    await expect(preds.placePrediction(u, tid, { matchId: m.id, market: 'EXACT_SCORE', selection: '1-0', stake: 50 })).rejects.toMatchObject({ code: 'market_closed' });
  });

  it('confirms results, settles predictions and progresses Swiss → playoffs → champion', async () => {
    const tid = (await t()).id;
    const data = await loadTournamentData(tid);
    const nicks = (teamId: string) => data.teams.find((x) => x.id === teamId)!.members.map((m) => m.player);
    const manual = async (matchId: string, aWins: boolean) => {
      const m = (await loadTournamentData(tid)).matches.find((x) => x.id === matchId)!;
      const stats = [...nicks(m.teamAId!).map((p) => ({ p, side: 'A' as const })), ...nicks(m.teamBId!).map((p) => ({ p, side: 'B' as const }))]
        .map(({ p, side }, i) => ({ playerId: p.id, side, nick: p.nickname, kills: 10 + i, deaths: 12, assists: 3 + (i % 4), adr: 70 + i, hsPct: 45, multiKills: [0, 0, 1, 2, 5], clutchesWon: i % 2 }));
      await ingest.addManualMap(admin, matchId, { mapName: 'Mirage', scoreA: aWins ? 13 : 8, scoreB: aWins ? 8 : 13, stats });
    };
    await manual(matchIds[0], true);
    await manual(matchIds[1], true);
    await expect(ingest.addManualMap(admin, matchIds[0], { mapName: 'Inferno', scoreA: 13, scoreB: 2, stats: [] })).rejects.toMatchObject({ code: 'all_maps_entered' });
    await engine.confirmResult(admin, matchIds[0]);
    await engine.confirmResult(admin, matchIds[1]);
    const users = await db.select().from(schema.users).where(sql`email like 'p%@appexoft.com'`).orderBy(schema.users.username);
    const [w1] = await db.select().from(schema.wallets).where(eq(schema.wallets.userId, users[0].id));
    const [won] = await db.select().from(schema.predictions).where(eq(schema.predictions.userId, users[0].id));
    expect(won.status).toBe('WON');
    expect(w1.balance).toBe(800 + won.potentialPayout);
    const [lost] = await db.select().from(schema.predictions).where(sql`${schema.predictions.userId} = ${users[1].id} and ${schema.predictions.status} <> 'OPEN'`);
    expect(['LOST', 'WON']).toContain(lost.status);
    // Round 2 (1-0 vs 1-0, 0-1 vs 0-1).
    const r2 = await engine.previewSwissRound(tid);
    await engine.confirmSwissRound(admin, tid, 2, r2.pairings);
    const d2 = await loadTournamentData(tid);
    for (const m of d2.matches.filter((x) => x.round === 2)) { await manual(m.id, true); await engine.confirmResult(admin, m.id); }
    await expect(engine.previewSwissRound(tid)).rejects.toMatchObject({ code: 'swiss_finished' });
    await engine.generatePlayoffs(admin, tid);
    const d3 = await loadTournamentData(tid);
    const final = d3.matches.find((m) => m.isFinal)!;
    expect(final.bo).toBe(3);
    expect(final.teamAId && final.teamBId).toBeTruthy();
    await manual(final.id, true);
    await expect(engine.confirmResult(admin, final.id)).rejects.toMatchObject({ code: 'result_not_decided' });
    await manual(final.id, true);
    await engine.confirmResult(admin, final.id);
    const done = await requireCurrentTournament();
    expect(done.status).toBe('COMPLETED');
    expect(done.championTeamId).toBe(final.teamAId);
    const [champ] = await db.select().from(schema.predictions).where(eq(schema.predictions.market, 'CHAMPION'));
    expect(champ.status).not.toBe('OPEN');
    const awards = await db.select().from(schema.playerAwards);
    expect(awards.some((a) => a.awardKey === 'mvp')).toBe(true);
    expect(awards.some((a) => a.awardKey === 'awper')).toBe(false); // no AWP data → unavailable, not invented
    const ach = await db.select().from(schema.playerAchievements);
    expect(ach.length).toBeGreaterThan(0);
  });
});

describe('rewards', () => {
  it('redeems atomically, respects balance and stock, refunds on rejection', async () => {
    // The shop ships hidden; it is switched on for this check.
    expect((await readSettings()).features.rewards).toBe(false);
    await saveSettings(db, { features: { ...(await readSettings()).features, rewards: true } });
    const users = await db.select().from(schema.users).where(sql`email like 'p%@appexoft.com'`).orderBy(schema.users.username);
    const u = users[10].id;
    const [socks] = await db.select().from(schema.rewards).where(eq(schema.rewards.slug, 'socks'));
    const [dayOff] = await db.select().from(schema.rewards).where(eq(schema.rewards.slug, 'day-off'));
    await expect(rewards.redeemReward(u, dayOff.id)).rejects.toMatchObject({ code: 'insufficient_balance' });
    const { adjustBalance } = await import('@/server/predictions');
    await expect(adjustBalance(admin, u, 600, '')).rejects.toMatchObject({ code: 'reason_required' });
    await adjustBalance(admin, u, 3000, 'Christmas quiz winner');
    const red = await rewards.redeemReward(u, socks.id);
    expect(red.status).toBe('PENDING'); // every reward waits for the organisers
    const [tshirt] = await db.select().from(schema.rewards).where(eq(schema.rewards.slug, 'christmas-beer'));
    await adjustBalance(admin, u, 6000, 'Test top-up');
    const r2 = await rewards.redeemReward(u, tshirt.id);
    expect(r2.status).toBe('PENDING');
    await expect(rewards.setRedemptionStatus(admin, r2.id, 'DELIVERED')).rejects.toMatchObject({ code: 'invalid_transition' });
    const [before] = await db.select().from(schema.wallets).where(eq(schema.wallets.userId, u));
    await rewards.setRedemptionStatus(admin, r2.id, 'REJECTED', 'Size out of stock');
    const [after] = await db.select().from(schema.wallets).where(eq(schema.wallets.userId, u));
    expect(after.balance).toBe(before.balance + 6000);
    const shop = await db.select().from(schema.rewards).where(eq(schema.rewards.active, true));
    expect(shop.map((r) => r.slug).sort()).toEqual(['christmas-beer', 'day-off', 'mug', 'socks']);
    const audits = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'economy.adjust'));
    expect(audits.length).toBeGreaterThanOrEqual(2);
  });
});

describe('fastcup parser', () => {
  it('rejects non-stats HTML clearly', async () => {
    expect(() => ingest.parseFastcupHtml('<html><body>nothing</body></html>', 'https://fastcup.net/cs2/matches/1')).toThrow();
  });
  it('parses a real stats page fixture when available', () => {
    let html: string;
    try { html = readFileSync('tests/fixtures/fastcup-stats.html', 'utf8'); } catch { return; }
    const m = ingest.parseFastcupHtml(html, 'https://fastcup.net/cs2/matches/1');
    expect(m.sides[0].players.length).toBeGreaterThan(0);
  });
});

describe('optional e-mail and test team', () => {
  it('registers without e-mail and creates a test team', async () => {
    await db.update(schema.tournaments).set({ status: 'REGISTRATION', registrationDeadline: null });
    const r = await reg.registerSolo({ fullName: 'No Mail Person', email: '', nickname: 'nomail', steamUrl: 'https://steamcommunity.com/profiles/76561198099999991', discord: 'nomail', telegram: 'tg_player_demo', joinFreeAgents: true, avatarUrl: null });
    const [p] = await db.select().from(schema.playerProfiles).where(eq(schema.playerProfiles.id, r.playerId));
    expect(p.email).toMatch(/@no-email\.invalid$/);
    const team = await reg.createTestTeam(admin);
    const members = await db.select().from(schema.teamMembers).where(eq(schema.teamMembers.teamId, team.id));
    expect(members).toHaveLength(5);
  });
});

describe('login by nickname', () => {
  it('accepts the CS2 nickname as login', async () => {
    const [p] = await db.select().from(schema.playerProfiles).where(sql`${schema.playerProfiles.userId} is not null`).limit(1);
    const { issueAuthToken } = await import('@/server/auth/core');
    const token = await db.transaction((tx) => issueAuthToken(tx, p.userId!, 'ACTIVATION'));
    await consumeAuthToken(token, 'NickLogin1234');
    const u = await login(p.nickname.toUpperCase(), 'NickLogin1234');
    expect(u.id).toBe(p.userId);
  });
});

describe('groups format, draw and fun bets', () => {
  it('draws two groups for 6 teams, plays round robin per group, crosses into playoffs and settles props', async () => {
    const t = await engine.createTournament(admin, { name: 'Groups Cup', edition: 2027, format: 'GROUPS_PLAYOFFS', registrationDeadline: null, startAt: null, playoffsAt: null, finalAt: null,
      settings: { teamCount: 6, teamSize: 5, swissRounds: 3, swissWinsToQualify: 2, swissLossesToEliminate: 2, qualificationSlots: 4, groupBo: 1, decidingBo: 1, playoffBo: 1, finalBo: 1, thirdPlaceMatch: false, mapPool: ['Overpass'] } });
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) {
      const team = await reg.createTestTeam(admin);
      const [r] = await db.select().from(schema.registrations).where(eq(schema.registrations.teamId, team.id));
      await reg.approveRegistration(admin, r.id);
      ids.push(team.id);
    }
    await expect(engine.startTournament(admin)).rejects.toMatchObject({ code: 'groups_not_drawn' });
    await engine.drawGroups(admin);
    const teams = await db.select().from(schema.teams).where(eq(schema.teams.tournamentId, t.id));
    const sizes = ['A', 'B'].map((g) => teams.filter((x) => x.groupLabel === g).length);
    expect(sizes).toEqual([3, 3]);
    await engine.startTournament(admin);
    let data = await loadTournamentData(t.id);
    expect(data.matches).toHaveLength(6); // 3 per group
    for (const m of data.matches) {
      const ga = teams.find((x) => x.id === m.teamAId)!.groupLabel, gb = teams.find((x) => x.id === m.teamBId)!.groupLabel;
      expect(ga).toBe(gb);
      expect(m.label).toBe(ga);
      expect(m.props.length).toBeGreaterThanOrEqual(6);
    }
    // A fun bet on the first match.
    const [bettor] = await db.select().from(schema.wallets).where(sql`${schema.wallets.balance} >= 100`).limit(1);
    const m0 = data.matches[0];
    const knife = m0.props.find((p) => p.key === 'knife')!;
    const bet = await preds.placePrediction(bettor.userId, t.id, { matchId: m0.id, market: 'PROP', propId: knife.id, selection: 'YES', stake: 100 });
    expect(Number(bet.odds)).toBeCloseTo(Number(knife.oddsYes));
    // Express: two different matches; the same match twice is rejected.
    const { placeExpress, myExpressBets } = await import('@/server/express');
    const m1 = data.matches[1];
    const bigfrag1 = m1.props.find((p) => p.key === 'bigfrag')!;
    await expect(placeExpress(bettor.userId, t.id, { stake: 50, legs: [
      { matchId: m0.id, market: 'MATCH_WINNER', selection: m0.teamAId!, title: 'w', pick: 'A' },
      { matchId: m0.id, market: 'PROP', propId: knife.id, selection: 'NO', title: 'k', pick: 'No' },
    ] })).rejects.toMatchObject({ code: 'express_same_match' });
    const xbet = await placeExpress(bettor.userId, t.id, { stake: 50, legs: [
      { matchId: m0.id, market: 'MATCH_WINNER', selection: m0.teamAId!, title: 'w', pick: 'A' },
      { matchId: m1.id, market: 'PROP', propId: bigfrag1.id, selection: 'YES', title: 'b', pick: 'Yes' },
    ] });
    expect(xbet.legs).toBe(2);
    const nicks = (teamId: string) => data.teams.find((x) => x.id === teamId)!.members.map((mm) => mm.player);
    for (const m of data.matches) {
      const stats = [...nicks(m.teamAId!).map((p) => ({ p, side: 'A' as const })), ...nicks(m.teamBId!).map((p) => ({ p, side: 'B' as const }))]
        .map(({ p, side }, i) => ({ playerId: p.id, side, nick: p.nickname, kills: side === 'A' ? 26 : 9, deaths: 12, assists: 3, adr: 80, hsPct: 45, multiKills: [0, 0, 1, 2, 5], clutchesWon: i % 2 }));
      await ingest.addManualMap(admin, m.id, { mapName: 'Overpass', scoreA: 13, scoreB: 9, stats });
      await engine.confirmResult(admin, m.id);
    }
    const props = await db.select().from(schema.matchProps).where(eq(schema.matchProps.matchId, m0.id));
    expect(props.find((p) => p.key === 'bigfrag')!.result).toBe('YES');
    expect(props.find((p) => p.key === 'overtime')!.result).toBe('NO');
    expect(props.find((p) => p.key === 'ace')!.result).toBe('NO');
    expect(props.find((p) => p.key === 'knife')!.result).toBeNull(); // waits for an admin
    const { resolveProp } = await import('@/server/props');
    const before = (await db.select().from(schema.wallets).where(eq(schema.wallets.userId, bettor.userId)))[0].balance;
    await resolveProp(admin, knife.id, 'YES');
    const after = (await db.select().from(schema.wallets).where(eq(schema.wallets.userId, bettor.userId)))[0].balance;
    expect(after - before).toBe(bet.potentialPayout);
    // Weapon events settle the knife/Zeus bets by themselves.
    const { setMapEvents } = await import('@/server/props');
    const [map0] = await db.select().from(schema.matchMaps).where(eq(schema.matchMaps.matchId, m0.id));
    await setMapEvents(admin, map0.id, { knifeKills: 0, zeusKills: 1, fireKills: 0 });
    const after2 = await db.select().from(schema.matchProps).where(eq(schema.matchProps.matchId, m0.id));
    expect(after2.find((p) => p.key === 'zeus')!.result).toBe('YES');
    expect(after2.find((p) => p.key === 'shame')!.result).toBe('NO');
    expect(after2.find((p) => p.key === 'blowout')!.result).toBe('NO');
    expect(after2.find((p) => p.key === 'pistols')!.result).toBe('VOID'); // manual maps have no round history
    const [xs] = await myExpressBets(bettor.userId);
    expect(xs.status).toBe('WON');
    expect(xs.payout).toBe(Math.floor(50 * Number(xs.legs[0].odds) * Number(xs.legs[1].odds)));
    // Safety net: weapon bets without data get refunded after the grace period.
    const { voidStaleProps } = await import('@/server/props');
    expect(await voidStaleProps(admin, -60_000)).toBeGreaterThan(0);
    const leftover = await db.select().from(schema.matchProps).where(sql`${schema.matchProps.key} in ('knife','zeus') and ${schema.matchProps.result} is null`);
    expect(leftover.filter((x) => data.matches.some((mm) => mm.id === x.matchId))).toHaveLength(0);
    // Match-winner settlement must not touch prop bets.
    const [settledBet] = await db.select().from(schema.predictions).where(eq(schema.predictions.id, bet.id));
    expect(settledBet.status).toBe('WON');
    await engine.generatePlayoffs(admin, t.id);
    data = await loadTournamentData(t.id);
    const semis = data.matches.filter((m) => m.stage.type === 'PLAYOFF' && m.round === 1);
    expect(semis).toHaveLength(2);
    for (const s of semis) {
      const ga = teams.find((x) => x.id === s.teamAId)!.groupLabel, gb = teams.find((x) => x.id === s.teamBId)!.groupLabel;
      expect(ga).not.toBe(gb); // crossed: A1–B2, B1–A2
    }
  });
});
