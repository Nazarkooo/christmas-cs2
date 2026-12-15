import { describe, expect, it } from 'vitest';
import { aggregatePlayers, computeAwards, rating1, type MapRow } from '@/server/stats/calc';
import { mapWinProbability, payoutFor, seriesScoreDistribution, seriesWinProbability, toOdds, type TeamForm } from '@/server/odds';
import { checkSteamProfile, parseSteamUrl } from '@/server/steam';

const row = (playerId: string, o: Partial<MapRow> = {}): MapRow => ({
  playerId, teamId: 'T', matchId: 'M1', mapId: 'X1', rounds: 24, mapWon: true, matchWon: true, kills: 20, deaths: 15, assists: 5, adr: 85, hsPct: 50,
  firstKills: 3, firstDeaths: 2, clutchesWon: 1, multiKills: [0, 0, 1, 3, 11], pistolRoundKills: 1, pistolRounds: 2,
  awpKills: null, rifleKills: null, pistolKills: null, utilityDamage: null, rating: 1.1, playedAt: null, ...o,
});

describe('stats', () => {
  it('computes HLTV rating 1.0', () => {
    expect(rating1(20, 15, 24, [0, 0, 1, 3, 11])).toBeGreaterThan(1);
    expect(rating1(0, 24, 24, [0, 0, 0, 0, 0])).toBe(0);
  });
  it('marks weapon awards unavailable without weapon data instead of inventing a winner', () => {
    const aggs = aggregatePlayers([row('p1'), row('p2', { kills: 10, rating: 0.8 })]);
    const awards = computeAwards(aggs, { minMapsShare: 0.5, headshotMinKills: 5, awpMinKills: 5 });
    expect(awards.find((a) => a.key === 'awper')!.available).toBe(false);
    expect(awards.find((a) => a.key === 'rifler')!.available).toBe(false);
    expect(awards.find((a) => a.key === 'mvp')!.ranking[0].playerId).toBe('p1');
    expect(awards.find((a) => a.key === 'topfragger')!.ranking[0].playerId).toBe('p1');
  });
});

describe('odds', () => {
  const blank = (id: string): TeamForm => ({ teamId: id, played: 0, wins: 0, recent: [], avgRating: null, avgKd: null, avgAdr: null, mapRecord: {}, h2h: {}, rosterChanged: false });
  const w = { winRate: 1, form: 0.8, headToHead: 0.5, rating: 1.2, kd: 0.6, adr: 0.6, map: 0.7, rosterChange: 0.3 };
  it('starts even with no data', () => { expect(mapWinProbability(blank('A'), blank('B'), w)).toBeCloseTo(0.5); });
  it('favours the stronger team', () => {
    const A = { ...blank('A'), played: 3, wins: 3, recent: [true, true, true], avgRating: 1.2 };
    const B = { ...blank('B'), played: 3, wins: 0, recent: [false, false, false], avgRating: 0.85 };
    expect(mapWinProbability(A, B, w)).toBeGreaterThan(0.7);
  });
  it('series distribution sums to 1 and odds include margin', () => {
    const d = seriesScoreDistribution(0.6, 3);
    expect(d.reduce((s, x) => s + x.p, 0)).toBeCloseTo(1);
    expect(seriesWinProbability(0.5, 5)).toBeCloseTo(0.5);
    expect(toOdds(0.5, 0.05)).toBe(1.9);
    expect(payoutFor(200, 2.1)).toBe(420);
  });
});

describe('steam', () => {
  it('parses profile URLs', () => {
    expect(parseSteamUrl('https://steamcommunity.com/profiles/76561198000000001/')).toEqual({ kind: 'id64', value: '76561198000000001' });
    expect(parseSteamUrl('steamcommunity.com/id/Some_Name')).toEqual({ kind: 'vanity', value: 'some_name' });
    expect(parseSteamUrl('https://example.com/id/x')).toBeNull();
  });
  it('never fabricates: without API key it goes to manual review', async () => {
    const r = await checkSteamProfile('https://steamcommunity.com/id/someone', 600, { apiKey: '' });
    expect(r.status).toBe('PENDING_MANUAL_REVIEW');
  });
  it('verifies playtime and does not reject private profiles', async () => {
    const mk = (games: unknown) => async (url: string) => ({ ok: true, status: 200, json: async () => (
      url.includes('ResolveVanity') ? { response: { success: 1, steamid: '76561198000000009' } }
        : url.includes('GetPlayerSummaries') ? { response: { players: [{ communityvisibilitystate: 3, personaname: 'x' }] } }
          : games) });
    const ok = await checkSteamProfile('steamcommunity.com/id/abc', 600, { apiKey: 'k', fetcher: mk({ response: { game_count: 1, games: [{ appid: 730, playtime_forever: 700 * 60 }] } }) });
    expect(ok.status).toBe('VERIFIED');
    const low = await checkSteamProfile('steamcommunity.com/id/abc', 600, { apiKey: 'k', fetcher: mk({ response: { game_count: 1, games: [{ appid: 730, playtime_forever: 100 * 60 }] } }) });
    expect(low.status).toBe('REJECTED');
    const priv = await checkSteamProfile('steamcommunity.com/id/abc', 600, { apiKey: 'k', fetcher: mk({ response: {} }) });
    expect(priv.status).toBe('PENDING_MANUAL_REVIEW');
  });
});
