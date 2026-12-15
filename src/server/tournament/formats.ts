// Pure tournament logic: Swiss pairings and standings, round robin fixtures, single-elimination brackets.
// No database access here, so every rule is unit-tested in isolation.

export type TeamRef = { id: string; seed: number };
export type PlayedMatch = {
  teamA: string; teamB: string; winner: string; round: number;
  roundsA: number; roundsB: number; mapsA: number; mapsB: number;
};

export const mapsToWin = (bo: number) => Math.floor(bo / 2) + 1;

export type StandingRow = {
  teamId: string; seed: number; played: number; wins: number; losses: number; points: number;
  roundsWon: number; roundsLost: number; roundDiff: number; mapsWon: number; mapsLost: number; mapDiff: number;
  buchholz: number; opponents: string[]; results: { round: number; opp: string; win: boolean }[];
  h2hWins: number; position: number; status: 'active' | 'qualified' | 'eliminated';
  tiedUnresolved?: boolean;
};

function baseRows(teams: TeamRef[], played: PlayedMatch[]) {
  const rows = new Map<string, StandingRow>();
  for (const t of teams) rows.set(t.id, {
    teamId: t.id, seed: t.seed, played: 0, wins: 0, losses: 0, points: 0, roundsWon: 0, roundsLost: 0, roundDiff: 0,
    mapsWon: 0, mapsLost: 0, mapDiff: 0, buchholz: 0, opponents: [], results: [], h2hWins: 0, position: 0, status: 'active',
  });
  for (const m of [...played].sort((a, b) => a.round - b.round)) {
    const A = rows.get(m.teamA), B = rows.get(m.teamB);
    if (!A || !B) continue;
    const aWon = m.winner === m.teamA;
    for (const [me, opp, won, rw, rl, mw, ml] of [
      [A, B, aWon, m.roundsA, m.roundsB, m.mapsA, m.mapsB],
      [B, A, !aWon, m.roundsB, m.roundsA, m.mapsB, m.mapsA],
    ] as const) {
      me.played++; me.opponents.push(opp.teamId); me.results.push({ round: m.round, opp: opp.teamId, win: won });
      if (won) me.wins++; else me.losses++;
      me.roundsWon += rw; me.roundsLost += rl; me.mapsWon += mw; me.mapsLost += ml;
    }
  }
  for (const r of rows.values()) { r.roundDiff = r.roundsWon - r.roundsLost; r.mapDiff = r.mapsWon - r.mapsLost; }
  return rows;
}

// Resolve ties inside equal groups by head-to-head among the tied teams, then seed.
function sortWithH2H(list: StandingRow[], key: (r: StandingRow) => number[]) {
  const cmp = (a: StandingRow, b: StandingRow) => {
    const x = key(a), y = key(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i];
    return 0;
  };
  list.sort((a, b) => cmp(a, b) || a.seed - b.seed);
  const out: StandingRow[] = [];
  for (let i = 0; i < list.length;) {
    let j = i + 1;
    while (j < list.length && cmp(list[i], list[j]) === 0) j++;
    const group = list.slice(i, j);
    if (group.length > 1) {
      const ids = new Set(group.map((g) => g.teamId));
      for (const g of group) g.h2hWins = g.results.filter((x) => ids.has(x.opp) && x.win).length;
      group.sort((a, b) => b.h2hWins - a.h2hWins || a.seed - b.seed);
      for (let k = 0; k < group.length - 1; k++) {
        if (group[k].h2hWins === group[k + 1].h2hWins && group[k].played) { group[k].tiedUnresolved = true; group[k + 1].tiedUnresolved = true; }
      }
    }
    out.push(...group);
    i = j;
  }
  out.forEach((r, i) => { r.position = i + 1; });
  return out;
}

export type SwissConfig = { rounds: number; winsToQualify: number; lossesToEliminate: number; qualificationSlots: number };

// Swiss standings. Buchholz = sum of opponents' (wins − losses), as in CS2 Majors.
// Tie-breakers: wins → losses → Buchholz → round difference → map difference → head-to-head → seed.
export function swissStandings(teams: TeamRef[], played: PlayedMatch[], cfg: SwissConfig, roundsPlayed: number): StandingRow[] {
  const rows = baseRows(teams, played);
  for (const r of rows.values()) {
    r.points = r.wins;
    r.buchholz = r.opponents.reduce((s, o) => s + ((rows.get(o)?.wins ?? 0) - (rows.get(o)?.losses ?? 0)), 0);
    if (r.wins >= cfg.winsToQualify) r.status = 'qualified';
    else if (r.losses >= cfg.lossesToEliminate) r.status = 'eliminated';
  }
  const list = sortWithH2H([...rows.values()], (r) => [r.wins, -r.losses, r.buchholz, r.roundDiff, r.mapDiff]);
  // After the configured number of rounds, remaining active teams are decided by standings.
  if (roundsPlayed >= cfg.rounds) {
    let slots = cfg.qualificationSlots - list.filter((r) => r.status === 'qualified').length;
    for (const r of list) {
      if (r.status !== 'active') continue;
      r.status = slots > 0 ? 'qualified' : 'eliminated';
      if (r.status === 'qualified') slots--;
    }
  }
  return list;
}

export const swissFinished = (rows: StandingRow[]) => rows.every((r) => r.status !== 'active');

// Round 1: top half of the seeds plays the bottom half (1v5, 2v6, … for 8 teams).
// Later rounds: teams with the same record play each other; within a pool the strongest (Buchholz, then seed)
// meets the weakest available opponent it has not played yet. Backtracking guarantees no rematches when possible.
export type Pairing = { teamA: string; teamB: string; pool: string };

export function swissPairings(teams: TeamRef[], played: PlayedMatch[], cfg: SwissConfig, round: number): Pairing[] {
  if (round === 1) {
    const s = [...teams].sort((a, b) => a.seed - b.seed);
    if (s.length % 2) throw new Error('odd_team_count');
    const half = s.length / 2;
    return s.slice(0, half).map((t, i) => ({ teamA: t.id, teamB: s[i + half].id, pool: '0-0' }));
  }
  const rows = swissStandings(teams, played, { ...cfg, rounds: Infinity }, 0).filter((r) => r.status === 'active');
  if (rows.length % 2) throw new Error('odd_active_count');
  const met = new Set(played.map((m) => [m.teamA, m.teamB].sort().join('|')));
  const pools = new Map<string, StandingRow[]>();
  for (const r of rows) {
    const k = `${r.wins}-${r.losses}`;
    if (!pools.has(k)) pools.set(k, []);
    pools.get(k)!.push(r);
  }
  // Highest record first; within a pool by Buchholz desc then seed asc.
  const ordered = [...pools.entries()].sort((a, b) => {
    const [aw, al] = a[0].split('-').map(Number), [bw, bl] = b[0].split('-').map(Number);
    return bw - aw || al - bl;
  });
  const queue: { row: StandingRow; pool: string }[] = [];
  for (const [k, list] of ordered) {
    list.sort((a, b) => b.buchholz - a.buchholz || a.seed - b.seed);
    for (const row of list) queue.push({ row, pool: k });
  }
  // Pair pool by pool; an odd team floats down into the next pool.
  const result: Pairing[] = [];
  let carry: { row: StandingRow; pool: string }[] = [];
  const poolKeys = ordered.map(([k]) => k);
  for (let pi = 0; pi < poolKeys.length; pi++) {
    const members = [...carry, ...queue.filter((q) => q.pool === poolKeys[pi])];
    carry = [];
    const pairs = pairWithinPool(members.map((m) => m.row.teamId), met);
    if (pairs && (members.length % 2 === 0 || pi === poolKeys.length - 1)) {
      result.push(...pairs.map(([a, b]) => ({ teamA: a, teamB: b, pool: poolKeys[pi] })));
      continue;
    }
    // Odd pool (or impossible without rematch): float the weakest team that allows a valid pairing.
    let done = false;
    for (let drop = members.length - 1; drop >= 0 && !done; drop--) {
      const rest = members.filter((_, i) => i !== drop).map((m) => m.row.teamId);
      const p = pairWithinPool(rest, met);
      if (p) { result.push(...p.map(([a, b]) => ({ teamA: a, teamB: b, pool: poolKeys[pi] }))); carry = [members[drop]]; done = true; }
    }
    if (!done) {
      // Last resort: allow a rematch rather than leaving a team without a match.
      const p = pairWithinPool(members.map((m) => m.row.teamId), new Set());
      if (!p) throw new Error('pairing_impossible');
      result.push(...p.map(([a, b]) => ({ teamA: a, teamB: b, pool: poolKeys[pi] })));
    }
  }
  if (carry.length) throw new Error('pairing_impossible');
  return result;
}

// Pair ids (already ordered strongest → weakest): strongest vs weakest not yet met, with backtracking.
function pairWithinPool(ids: string[], met: Set<string>): [string, string][] | null {
  if (ids.length % 2) return null;
  if (!ids.length) return [];
  const [first, ...rest] = ids;
  for (let i = rest.length - 1; i >= 0; i--) {
    const opp = rest[i];
    if (met.has([first, opp].sort().join('|'))) continue;
    const sub = pairWithinPool(rest.filter((_, k) => k !== i), met);
    if (sub) return [[first, opp], ...sub];
  }
  return null;
}

// Best-of for a Swiss match: deciding matches (qualification or elimination on the line) use decidingBo.
export function swissMatchBo(rowA: { wins: number; losses: number }, rowB: { wins: number; losses: number }, cfg: SwissConfig, groupBo: number, decidingBo: number) {
  const deciding = [rowA, rowB].some((r) => r.wins === cfg.winsToQualify - 1 || r.losses === cfg.lossesToEliminate - 1);
  return deciding ? decidingBo : groupBo;
}

// Round robin: circle method. Returns rounds of pairings; a bye is dropped for odd counts.
export function roundRobinFixtures(teamIds: string[]): Pairing[][] {
  const ids = [...teamIds];
  if (ids.length % 2) ids.push('__bye__');
  const n = ids.length;
  const rounds: Pairing[][] = [];
  const arr = [...ids];
  for (let r = 0; r < n - 1; r++) {
    const pairs: Pairing[] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      if (a !== '__bye__' && b !== '__bye__') pairs.push(r % 2 === 0 ? { teamA: a, teamB: b, pool: `R${r + 1}` } : { teamA: b, teamB: a, pool: `R${r + 1}` });
    }
    rounds.push(pairs);
    arr.splice(1, 0, arr.pop()!);
  }
  return rounds;
}

// Round robin standings: 3 points per win; tie-breakers points → head-to-head → round diff → map diff → seed.
export function roundRobinStandings(teams: TeamRef[], played: PlayedMatch[]): StandingRow[] {
  const rows = baseRows(teams, played);
  for (const r of rows.values()) r.points = r.wins * 3;
  return sortWithH2H([...rows.values()], (r) => [r.points]).map((r) => r).sort((a, b) => {
    // Within equal points and equal h2h, round diff then map diff decide.
    if (a.points !== b.points) return b.points - a.points;
    if (a.h2hWins !== b.h2hWins) return b.h2hWins - a.h2hWins;
    return b.roundDiff - a.roundDiff || b.mapDiff - a.mapDiff || a.seed - b.seed;
  }).map((r, i) => ({ ...r, position: i + 1 }));
}

// Standard bracket seed order: [1, 8, 4, 5, 2, 7, 3, 6] for 8.
export function bracketSeedOrder(size: number): number[] {
  let order = [1, 2];
  while (order.length < size) {
    const n = order.length * 2 + 1;
    order = order.flatMap((s) => [s, n - s]);
  }
  return order;
}

export type BracketMatch = {
  key: string; round: number; slot: number; teamA: string | null; teamB: string | null;
  next: { key: string; slot: 'A' | 'B' } | null; loserNext: { key: string; slot: 'A' | 'B' } | null;
  isFinal: boolean; isThirdPlace: boolean; label: string;
};

// Single elimination with byes for non-power-of-two fields. Top seeds receive the byes;
// a team with a bye is placed straight into its second-round slot.
export function buildBracket(seededTeamIds: string[], thirdPlace: boolean): BracketMatch[] {
  const n = seededTeamIds.length;
  if (n < 2) throw new Error('not_enough_teams');
  let size = 1;
  while (size < n) size *= 2;
  const rounds = Math.log2(size);
  const order = bracketSeedOrder(size);
  const roundName = (r: number) => {
    const left = size / 2 ** (r - 1);
    return left === 2 ? 'Grand Final' : left === 4 ? 'Semi-final' : left === 8 ? 'Quarter-final' : `Round of ${left}`;
  };
  const out: BracketMatch[] = [];
  for (let r = 1; r <= rounds; r++) {
    const count = size / 2 ** r;
    for (let s = 0; s < count; s++) {
      out.push({
        key: `R${r}M${s}`, round: r, slot: s, teamA: null, teamB: null,
        next: r < rounds ? { key: `R${r + 1}M${Math.floor(s / 2)}`, slot: s % 2 === 0 ? 'A' : 'B' } : null,
        loserNext: null, isFinal: r === rounds, isThirdPlace: false, label: roundName(r),
      });
    }
  }
  if (thirdPlace && rounds >= 2) {
    out.push({ key: 'THIRD', round: rounds, slot: 1, teamA: null, teamB: null, next: null, loserNext: null, isFinal: false, isThirdPlace: true, label: 'Third place' });
    out.filter((m) => m.round === rounds - 1).forEach((m, i) => { m.loserNext = { key: 'THIRD', slot: i === 0 ? 'A' : 'B' }; });
  }
  const byKey = new Map(out.map((m) => [m.key, m]));
  for (let s = 0; s < size / 2; s++) {
    const seedA = order[2 * s], seedB = order[2 * s + 1];
    const a = seededTeamIds[seedA - 1] ?? null, b = seededTeamIds[seedB - 1] ?? null;
    const m = byKey.get(`R1M${s}`)!;
    m.teamA = a; m.teamB = b;
  }
  // Byes: advance the lone team and drop the empty first-round match.
  const result: BracketMatch[] = [];
  for (const m of out) {
    if (m.round === 1 && (!m.teamA || !m.teamB)) {
      const team = m.teamA || m.teamB;
      if (team && m.next) {
        const nm = byKey.get(m.next.key)!;
        if (m.next.slot === 'A') nm.teamA = team; else nm.teamB = team;
      }
      continue;
    }
    result.push(m);
  }
  return result;
}
