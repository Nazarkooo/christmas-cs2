import { describe, expect, it } from 'vitest';
import { buildBracket, bracketSeedOrder, roundRobinFixtures, roundRobinStandings, swissMatchBo, swissPairings, swissStandings, type PlayedMatch } from '@/server/tournament/formats';

const teams = Array.from({ length: 8 }, (_, i) => ({ id: `T${i + 1}`, seed: i + 1 }));
const cfg = { rounds: 3, winsToQualify: 2, lossesToEliminate: 2, qualificationSlots: 4 };
const win = (a: string, b: string, round: number, ra = 13, rb = 7): PlayedMatch => ({ teamA: a, teamB: b, winner: a, round, roundsA: ra, roundsB: rb, mapsA: 1, mapsB: 0 });

describe('Swiss', () => {
  it('round 1 pairs top half against bottom half', () => {
    expect(swissPairings(teams, [], cfg, 1).map((p) => `${p.teamA}-${p.teamB}`)).toEqual(['T1-T5', 'T2-T6', 'T3-T7', 'T4-T8']);
  });
  it('round 2 pairs identical records without rematches', () => {
    const r1 = [win('T1', 'T5', 1), win('T2', 'T6', 1), win('T3', 'T7', 1), win('T4', 'T8', 1)];
    const p = swissPairings(teams, r1, cfg, 2);
    expect(p).toHaveLength(4);
    const rec = new Map<string, string>([...['T1', 'T2', 'T3', 'T4'].map((t) => [t, '1-0'] as [string, string]), ...['T5', 'T6', 'T7', 'T8'].map((t) => [t, '0-1'] as [string, string])]);
    for (const x of p) expect(rec.get(x.teamA)).toBe(rec.get(x.teamB));
    const met = new Set(r1.map((m) => [m.teamA, m.teamB].sort().join()));
    for (const x of p) expect(met.has([x.teamA, x.teamB].sort().join())).toBe(false);
  });
  it('qualifies and eliminates, computes Buchholz, and pairs only 1-1 teams in round 3', () => {
    const r1 = [win('T1', 'T5', 1), win('T2', 'T6', 1), win('T3', 'T7', 1), win('T4', 'T8', 1)];
    const r2 = [win('T1', 'T4', 2), win('T2', 'T3', 2), win('T5', 'T8', 2), win('T6', 'T7', 2)];
    const st = swissStandings(teams, [...r1, ...r2], cfg, 2);
    expect(st.filter((r) => r.status === 'qualified').map((r) => r.teamId).sort()).toEqual(['T1', 'T2']);
    expect(st.filter((r) => r.status === 'eliminated').map((r) => r.teamId).sort()).toEqual(['T7', 'T8']);
    const t1 = st.find((r) => r.teamId === 'T1')!;
    expect(t1.buchholz).toBe(0 + 0); // T5 (1-1) + T4 (1-1)
    const p3 = swissPairings(teams, [...r1, ...r2], cfg, 3);
    expect(p3).toHaveLength(2);
    for (const x of p3) expect(['T3', 'T4', 'T5', 'T6']).toContain(x.teamA);
    expect(swissMatchBo({ wins: 1, losses: 1 }, { wins: 1, losses: 1 }, cfg, 1, 3)).toBe(3);
    expect(swissMatchBo({ wins: 0, losses: 0 }, { wins: 0, losses: 0 }, cfg, 1, 3)).toBe(1);
  });
  it('fills remaining slots by standings once the round limit is reached', () => {
    const r1 = [win('T1', 'T5', 1), win('T2', 'T6', 1), win('T3', 'T7', 1), win('T4', 'T8', 1)];
    const st = swissStandings(teams, r1, { ...cfg, rounds: 1, qualificationSlots: 4 }, 1);
    expect(st.filter((r) => r.status === 'qualified')).toHaveLength(4);
  });
});

describe('Round robin', () => {
  it('generates every pairing exactly once', () => {
    const ids = ['A', 'B', 'C', 'D', 'E'];
    const rounds = roundRobinFixtures(ids);
    const all = rounds.flat().map((p) => [p.teamA, p.teamB].sort().join());
    expect(new Set(all).size).toBe(10);
    expect(all).toHaveLength(10);
  });
  it('ranks by points then head-to-head', () => {
    const t = ['A', 'B', 'C'].map((id, i) => ({ id, seed: i + 1 }));
    const st = roundRobinStandings(t, [win('B', 'A', 1), win('A', 'C', 2), win('B', 'C', 3)]);
    expect(st.map((r) => r.teamId)).toEqual(['B', 'A', 'C']);
    expect(st[0].points).toBe(6);
  });
});

describe('Bracket', () => {
  it('uses standard seeding', () => { expect(bracketSeedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]); });
  it('builds 4-team bracket with third place match', () => {
    const b = buildBracket(['S1', 'S2', 'S3', 'S4'], true);
    const semis = b.filter((m) => m.round === 1);
    expect(semis.map((m) => [m.teamA, m.teamB])).toEqual([['S1', 'S4'], ['S2', 'S3']]);
    expect(b.find((m) => m.isFinal)).toBeTruthy();
    expect(semis.every((m) => m.loserNext?.key === 'THIRD')).toBe(true);
  });
  it('gives byes to top seeds', () => {
    const b = buildBracket(['S1', 'S2', 'S3', 'S4', 'S5', 'S6'], false);
    expect(b.filter((m) => m.round === 1)).toHaveLength(2);
    const r2 = b.filter((m) => m.round === 2);
    expect(r2.flatMap((m) => [m.teamA, m.teamB]).filter(Boolean).sort()).toEqual(['S1', 'S2']);
  });
});
