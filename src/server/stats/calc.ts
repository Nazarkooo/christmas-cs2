// Statistics, awards and consistency maths. Pure functions over per-map rows.

const r2 = (x: number) => Math.round(x * 100) / 100;

// HLTV Rating 1.0: (KillRating + 0.7 × SurvivalRating + MultiKillRating) / 2.7.
export function rating1(k: number, d: number, rounds: number, mk: number[] | null) {
  if (!rounds) return 0;
  const [k5, k4, k3, k2] = mk || [0, 0, 0, 0];
  const k1 = Math.max(0, k - 5 * k5 - 4 * k4 - 3 * k3 - 2 * k2);
  const kr = k / rounds / 0.679;
  const sr = (rounds - d) / rounds / 0.317;
  const mkr = (k1 + 4 * k2 + 9 * k3 + 16 * k4 + 25 * k5) / rounds / 1.277;
  return r2((kr + 0.7 * sr + mkr) / 2.7);
}

export type MapRow = {
  playerId: string; teamId: string | null; matchId: string; mapId: string; rounds: number; mapWon: boolean; matchWon: boolean | null;
  kills: number; deaths: number; assists: number; adr: number; hsPct: number;
  firstKills: number | null; firstDeaths: number | null; clutchesWon: number | null; multiKills: number[] | null;
  pistolRoundKills: number | null; pistolRounds: number;
  awpKills: number | null; rifleKills: number | null; pistolKills: number | null; utilityDamage: number | null;
  rating: number; playedAt: Date | null;
};

const opt = () => ({ sum: 0, rounds: 0, maps: 0 });
type Opt = ReturnType<typeof opt>;
const addOpt = (o: Opt, v: number | null, rounds: number) => { if (v == null) return; o.sum += v; o.rounds += rounds; o.maps++; };

export type PlayerAgg = {
  playerId: string; teamId: string | null; maps: number; matches: number; matchWins: number; mapWins: number; rounds: number;
  kills: number; deaths: number; assists: number; kd: number; diff: number; adr: number; hsPct: number; hsKills: number; kpr: number;
  rating: number; mapRatings: number[]; consistency: number | null;
  firstKills: number | null; firstDeaths: number | null; clutchesWon: number | null; aces: number | null; multi4: number | null;
  pistolRoundKills: number | null; pistolRounds: number;
  awpKills: number | null; rifleKills: number | null; pistolKills: number | null; utilityDamage: number | null;
  awpRounds: number; rifleRounds: number; utilityRounds: number;
  maxAssistsMap: number; bestHsMap: number; winRate: number;
};

export function aggregatePlayers(rows: MapRow[]): PlayerAgg[] {
  const by = new Map<string, MapRow[]>();
  for (const r of rows) { if (!by.has(r.playerId)) by.set(r.playerId, []); by.get(r.playerId)!.push(r); }
  const out: PlayerAgg[] = [];
  for (const [playerId, list] of by) {
    const sum = (f: (r: MapRow) => number) => list.reduce((s, r) => s + f(r), 0);
    const optSum = (f: (r: MapRow) => number | null) => { const o = opt(); for (const r of list) addOpt(o, f(r), r.rounds); return o; };
    const rounds = sum((r) => r.rounds);
    const kills = sum((r) => r.kills), deaths = sum((r) => r.deaths), assists = sum((r) => r.assists);
    const hsKills = sum((r) => (r.hsPct / 100) * r.kills);
    const matchIds = new Set(list.map((r) => r.matchId));
    const wonMatches = new Set(list.filter((r) => r.matchWon).map((r) => r.matchId));
    const decided = new Set(list.filter((r) => r.matchWon !== null).map((r) => r.matchId));
    const fk = optSum((r) => r.firstKills), fd = optSum((r) => r.firstDeaths), cl = optSum((r) => r.clutchesWon);
    const aces = optSum((r) => (r.multiKills ? r.multiKills[0] : null)), m4 = optSum((r) => (r.multiKills ? r.multiKills[1] : null));
    const prk = optSum((r) => r.pistolRoundKills), awp = optSum((r) => r.awpKills), rifle = optSum((r) => r.rifleKills);
    const pist = optSum((r) => r.pistolKills), util = optSum((r) => r.utilityDamage);
    const mapRatings = list.map((r) => r.rating);
    const mean = mapRatings.reduce((s, x) => s + x, 0) / mapRatings.length;
    const sd = Math.sqrt(mapRatings.reduce((s, x) => s + (x - mean) ** 2, 0) / mapRatings.length);
    out.push({
      playerId, teamId: list[list.length - 1].teamId, maps: list.length, matches: matchIds.size, matchWins: wonMatches.size,
      mapWins: list.filter((r) => r.mapWon).length, rounds, kills, deaths, assists,
      kd: deaths ? r2(kills / deaths) : kills, diff: kills - deaths, adr: rounds ? Math.round(sum((r) => r.adr * r.rounds) / rounds) : 0,
      hsPct: kills ? Math.round((hsKills / kills) * 100) : 0, hsKills: Math.round(hsKills), kpr: rounds ? r2(kills / rounds) : 0,
      rating: rounds ? r2(sum((r) => r.rating * r.rounds) / rounds) : 0, mapRatings,
      consistency: list.length >= 3 ? r2(mean - sd) : null,
      firstKills: fk.maps ? fk.sum : null, firstDeaths: fd.maps ? fd.sum : null, clutchesWon: cl.maps ? cl.sum : null,
      aces: aces.maps ? aces.sum : null, multi4: m4.maps ? m4.sum : null,
      pistolRoundKills: prk.maps ? prk.sum : null, pistolRounds: list.reduce((s, r) => s + (r.pistolRoundKills == null ? 0 : r.pistolRounds), 0),
      awpKills: awp.maps ? awp.sum : null, rifleKills: rifle.maps ? rifle.sum : null, pistolKills: pist.maps ? pist.sum : null,
      utilityDamage: util.maps ? util.sum : null, awpRounds: awp.rounds, rifleRounds: rifle.rounds, utilityRounds: util.rounds,
      maxAssistsMap: Math.max(...list.map((r) => r.assists)),
      bestHsMap: Math.max(...list.filter((r) => r.kills >= 15).map((r) => r.hsPct), 0),
      winRate: decided.size ? Math.round((wonMatches.size / decided.size) * 100) : 0,
    });
  }
  return out.sort((a, b) => b.rating - a.rating);
}

export const AWARD_KEYS = ['mvp', 'rifler', 'awper', 'pistol', 'clutcher', 'support', 'consistent', 'topfragger', 'deaths', 'headshot'] as const;
export type AwardKey = (typeof AWARD_KEYS)[number];
export type AwardResult = {
  key: AwardKey; available: boolean; unavailableReason?: string; basis?: string;
  ranking: { playerId: string; score: number; value: string }[];
};

export type AwardConfig = { minMapsShare: number; headshotMinKills: number; awpMinKills: number };

// Every award is computed only from data that exists. Missing inputs make the award unavailable instead of guessing.
export function computeAwards(players: PlayerAgg[], cfg: AwardConfig): AwardResult[] {
  const maxMaps = Math.max(0, ...players.map((p) => p.maps));
  const minMaps = Math.max(1, Math.ceil(maxMaps * cfg.minMapsShare));
  const qualified = players.filter((p) => p.maps >= minMaps);
  const rank = (key: AwardKey, pool: PlayerAgg[], score: (p: PlayerAgg) => number | null, value: (p: PlayerAgg) => string, basis: string, reason = 'no_data'): AwardResult => {
    const scored = pool.map((p) => ({ p, s: score(p) })).filter((x): x is { p: PlayerAgg; s: number } => x.s != null && Number.isFinite(x.s));
    if (!scored.length) return { key, available: false, unavailableReason: reason, ranking: [] };
    scored.sort((a, b) => b.s - a.s || b.p.rating - a.p.rating);
    return { key, available: true, basis, ranking: scored.slice(0, 3).map(({ p, s }) => ({ playerId: p.playerId, score: r2(s), value: value(p) })) };
  };
  if (!players.length) return AWARD_KEYS.map((key) => ({ key, available: false, unavailableReason: 'no_matches', ranking: [] }));
  return [
    rank('mvp', qualified, (p) => p.rating + (p.adr - 75) / 1000 + (p.kd - 1) / 100, (p) => p.rating.toFixed(2), 'rating'),
    rank('rifler', qualified.filter((p) => p.rifleKills != null && p.rifleRounds > 0),
      (p) => (p.rifleKills! / p.rifleRounds) * (p.consistency != null ? 0.75 + Math.max(0, p.consistency) / 4 : 1),
      (p) => `${p.rifleKills} rifle kills`, 'rifle_kpr_consistency', 'no_weapon_data'),
    rank('awper', qualified.filter((p) => p.awpKills != null && p.awpKills >= cfg.awpMinKills),
      (p) => p.awpKills! / Math.max(1, p.awpRounds), (p) => `${p.awpKills} AWP kills`, 'awp_kpr', 'no_weapon_data'),
    rank('pistol', qualified.filter((p) => p.pistolRoundKills != null && p.pistolRounds > 0),
      (p) => p.pistolRoundKills! / p.pistolRounds, (p) => `${p.pistolRoundKills} kills / ${p.pistolRounds} pistol rounds`, 'pistol_round_kpr', 'no_round_data'),
    rank('clutcher', players.filter((p) => p.clutchesWon != null && p.clutchesWon > 0),
      (p) => p.clutchesWon! + p.rating / 10, (p) => `${p.clutchesWon} clutches won`, 'clutches_won', 'no_clutch_data'),
    rank('support', qualified, (p) => p.assists / Math.max(1, p.rounds) * 100 + (p.utilityDamage != null ? (p.utilityDamage / Math.max(1, p.utilityRounds)) : 0) + p.mapWins / Math.max(1, p.maps) * 5,
      (p) => `${p.assists} assists${p.utilityDamage != null ? ` · ${p.utilityDamage} utility dmg` : ''}`,
      players.some((p) => p.utilityDamage != null) ? 'assists_utility_wins' : 'assists_wins'),
    rank('consistent', qualified.filter((p) => p.consistency != null), (p) => p.consistency!, (p) => `${p.consistency!.toFixed(2)} (${p.maps} maps)`, 'rating_mean_minus_sd', 'not_enough_maps'),
    rank('topfragger', players, (p) => p.kills, (p) => `${p.kills} kills`, 'kills'),
    rank('deaths', players, (p) => p.deaths, (p) => `${p.deaths} deaths`, 'deaths'),
    rank('headshot', players.filter((p) => p.kills >= cfg.headshotMinKills), (p) => p.hsPct, (p) => `${p.hsPct}% HS (${p.kills} kills)`, 'hs_pct', 'not_enough_kills'),
  ];
}

// Pistol rounds are rounds 1 and 13 (MR12). Counts kills by roster nicknames from the round timeline.
export function pistolRoundKills(rounds: { n: number; killsA: string[]; killsB: string[] }[], side: 'A' | 'B', nick: string) {
  if (!rounds.length) return null;
  const pist = rounds.filter((r) => r.n === 1 || r.n === 13);
  return pist.reduce((s, r) => s + (side === 'A' ? r.killsA : r.killsB).filter((k) => k === nick).length, 0);
}

export const levelForXp = (xp: number) => Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1;
export const xpForLevel = (level: number) => (level - 1) ** 2 * 100;
