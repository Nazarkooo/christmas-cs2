// Configurable probability model for AppexCoins predictions. Uses only real tournament data;
// with no data both teams start equal. Probabilities become decimal odds with a configurable margin.

export type TeamForm = {
  teamId: string;
  played: number; wins: number;
  recent: boolean[];                 // most recent last
  avgRating: number | null; avgKd: number | null; avgAdr: number | null;
  mapRecord: Record<string, { played: number; wins: number }>;
  h2h: Record<string, { played: number; wins: number }>;
  rosterChanged: boolean;
  avgHours?: number | null;          // average CS2 hours (Steam) of the active roster
};

export type Weights = { winRate: number; form: number; headToHead: number; rating: number; kd: number; adr: number; map: number; rosterChange: number; hours?: number };

const logit = (p: number) => Math.log(p / (1 - p));
const clampP = (p: number) => Math.min(0.92, Math.max(0.08, p));
const smooth = (w: number, n: number) => (w + 1) / (n + 2);

function formScore(recent: boolean[]) {
  if (!recent.length) return 0.5;
  const last = recent.slice(-3);
  let s = 0, wsum = 0;
  last.forEach((won, i) => { const w = i + 1; s += (won ? 1 : 0) * w; wsum += w; });
  return (s + 0.5) / (wsum + 1);
}

// Probability that A beats B on one map.
export function mapWinProbability(A: TeamForm, B: TeamForm, w: Weights, mapName?: string) {
  let diff = 0;
  diff += w.winRate * (logit(smooth(A.wins, A.played)) - logit(smooth(B.wins, B.played)));
  diff += w.form * (logit(formScore(A.recent)) - logit(formScore(B.recent)));
  const h = A.h2h[B.teamId];
  if (h && h.played) diff += w.headToHead * logit(smooth(h.wins, h.played));
  if (A.avgRating != null && B.avgRating != null) diff += w.rating * (A.avgRating - B.avgRating) * 4;
  if (A.avgKd != null && B.avgKd != null) diff += w.kd * (A.avgKd - B.avgKd) * 2;
  if (A.avgAdr != null && B.avgAdr != null) diff += w.adr * (A.avgAdr - B.avgAdr) / 15;
  if (mapName) {
    const a = A.mapRecord[mapName], b = B.mapRecord[mapName];
    diff += w.map * (logit(smooth(a?.wins ?? 0, a?.played ?? 0)) - logit(smooth(b?.wins ?? 0, b?.played ?? 0)));
  }
  // Experience prior from Steam hours: decides the first matches, then fades as real results arrive.
  if (A.avgHours && B.avgHours) {
    const games = Math.min(A.played, B.played);
    const fade = games === 0 ? 1 : games === 1 ? 0.45 : games === 2 ? 0.25 : 0.12;
    diff += (w.hours ?? 1) * fade * Math.log(Math.max(100, A.avgHours) / Math.max(100, B.avgHours)) * 1.1;
  }
  if (A.rosterChanged) diff -= w.rosterChange * 0.5;
  if (B.rosterChanged) diff += w.rosterChange * 0.5;
  // Dampen: a small league has noisy data.
  return clampP(1 / (1 + Math.exp(-diff * 0.6)));
}

// Distribution of series scores (A maps, B maps) for a best-of-N given per-map probability p.
export function seriesScoreDistribution(p: number, bo: number) {
  const need = Math.floor(bo / 2) + 1;
  const C = (n: number, k: number) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };
  const out: { a: number; b: number; p: number }[] = [];
  for (let lost = 0; lost < need; lost++) out.push({ a: need, b: lost, p: C(need - 1 + lost, lost) * p ** need * (1 - p) ** lost });
  for (let won = 0; won < need; won++) out.push({ a: won, b: need, p: C(need - 1 + won, won) * (1 - p) ** need * p ** won });
  return out;
}

export function seriesWinProbability(p: number, bo: number) {
  return seriesScoreDistribution(p, bo).filter((x) => x.a > x.b).reduce((s, x) => s + x.p, 0);
}

export function toOdds(prob: number, margin: number) {
  const o = 1 / (Math.max(0.01, prob) * (1 + margin));
  return Math.min(50, Math.max(1.01, Math.round(o * 100) / 100));
}

export const payoutFor = (stake: number, odds: number) => Math.floor(stake * odds);

// Champion probabilities from a strength score per remaining team (softmax over strengths).
export function championProbabilities(strengths: { teamId: string; strength: number }[]) {
  const exps = strengths.map((s) => ({ teamId: s.teamId, e: Math.exp(1.1 * s.strength) }));
  const total = exps.reduce((s, x) => s + x.e, 0) || 1;
  return exps.map((x) => ({ teamId: x.teamId, p: x.e / total }));
}

export function teamStrength(t: TeamForm) {
  const hours = t.avgHours ? Math.log(Math.max(100, t.avgHours) / 1500) * (t.played ? 0.3 : 0.8) : 0;
  return logit(smooth(t.wins, t.played)) * 0.8 + logit(formScore(t.recent)) * 0.4 + (t.avgRating != null ? (t.avgRating - 1) * 3 : 0) + hours;
}

// ---------- In-play (live) model ----------
// CS2 maps: first to 13 rounds (MR12); at 12:12 overtime blocks of 6 rounds, first to 4 wins the block,
// 3:3 starts a new block. r = probability that team A wins a single round.

/** Rounds each side still needs to win the map from score a:b. */
export function roundsToWin(a: number, b: number) {
  if (a >= 12 && b >= 12) {
    const k = Math.floor((Math.min(a, b) - 12) / 3);
    const target = 16 + 3 * k;
    return { a: Math.max(0, target - a), b: Math.max(0, target - b) };
  }
  return { a: Math.max(0, 13 - a), b: Math.max(0, 13 - b) };
}

function liveTables(r: number) {
  // Overtime block (relative scores 0..4), with the 3:3 renewal solved by fixed-point iteration.
  let F = 0.5;
  let g: number[][] = [];
  for (let it = 0; it < 60; it++) {
    g = Array.from({ length: 5 }, () => Array(5).fill(0));
    for (let x = 4; x >= 0; x--) for (let y = 4; y >= 0; y--) {
      if (x === 4 && y < 4) g[x][y] = 1;
      else if (y === 4 && x < 4) g[x][y] = 0;
      else if (x === 4 && y === 4) g[x][y] = 0.5;
      else if (x === 3 && y === 3) g[x][y] = F;
      else g[x][y] = r * g[x + 1][y] + (1 - r) * g[x][y + 1];
    }
    const nf = g[0][0];
    if (Math.abs(nf - F) < 1e-9) { F = nf; break; }
    F = nf;
  }
  const h: number[][] = Array.from({ length: 14 }, () => Array(14).fill(0));
  for (let a = 13; a >= 0; a--) for (let b = 13; b >= 0; b--) {
    if (a === 13 && b < 13) h[a][b] = 1;
    else if (b === 13) h[a][b] = 0;
    else if (a === 12 && b === 12) h[a][b] = F;
    else h[a][b] = r * h[a + 1][b] + (1 - r) * h[a][b + 1];
  }
  return { g, h };
}

/** Probability that A wins the map from the current score a:b with round-win probability r. */
export function mapWinFromScore(a: number, b: number, r: number) {
  const { g, h } = liveTables(r);
  if (a >= 12 && b >= 12) {
    const k = Math.floor((Math.min(a, b) - 12) / 3);
    const x = Math.min(4, a - 12 - 3 * k), y = Math.min(4, b - 12 - 3 * k);
    return g[x][y];
  }
  return h[Math.min(13, a)][Math.min(13, b)];
}

/** Round-win probability that reproduces a pre-match map-win probability p. */
export function roundProbForMap(p: number) {
  let lo = 0.02, hi = 0.98;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (mapWinFromScore(0, 0, mid) < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Probability that A wins the series: maps already won, the live map (pCur) and later maps (pNext each). */
export function seriesWinFromState(mapsA: number, mapsB: number, bo: number, pCur: number, pNext: number) {
  const need = Math.floor(bo / 2) + 1;
  const S = (x: number, y: number): number => (x >= need ? 1 : y >= need ? 0 : pNext * S(x + 1, y) + (1 - pNext) * S(x, y + 1));
  if (mapsA >= need) return 1;
  if (mapsB >= need) return 0;
  return pCur * S(mapsA + 1, mapsB) + (1 - pCur) * S(mapsA, mapsB + 1);
}
