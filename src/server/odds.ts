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
