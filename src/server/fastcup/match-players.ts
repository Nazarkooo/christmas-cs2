// Map FastCup nicknames to registered players: FastCup profile id first (stable), then nickname similarity,
// then elimination when exactly one player is left on each side.
export type RosterPlayer = { id: string; nickname: string; fullName: string; fastcupIds: string[] };

const norm = (s: string) => String(s || '').toLowerCase().normalize('NFKD').replace(/_\d+$/u, '').replace(/[^\p{L}\p{N}]/gu, '');
function lev(a: string, b: string) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}
const TR: Record<string, string> = { а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia' };
const translit = (s: string) => String(s || '').toLowerCase().split('').map((c) => (c in TR ? TR[c] : c)).join('');

export function similarity(fc: { nick: string; profileId: string | null }, p: RosterPlayer) {
  if (fc.profileId && p.fastcupIds.includes(fc.profileId)) return 2;
  const n = norm(fc.nick);
  if (!n) return 0;
  let best = 0;
  for (const w of String(p.fullName || '').split(/\s+/)) {
    const c = norm(translit(w));
    if (c.length < 4) continue;
    const r = 1 - lev(n, c) / Math.max(n.length, c.length);
    if (r >= 0.85) best = Math.max(best, r * 0.95);
  }
  const c = norm(p.nickname);
  if (c) {
    if (c === n) return Math.max(best, 1);
    if (c.length >= 4 && n.length >= 4 && (c.includes(n) || n.includes(c))) best = Math.max(best, 0.85);
    best = Math.max(best, 1 - lev(n, c) / Math.max(n.length, c.length));
  }
  return best;
}

const THRESHOLD = 0.7;

export function assignSide(players: { nick: string; profileId: string | null }[], roster: RosterPlayer[]): (string | null)[] {
  const out: (string | null)[] = players.map(() => null);
  const pairs: { i: number; j: number; s: number }[] = [];
  players.forEach((p, i) => roster.forEach((rp, j) => { const s = similarity(p, rp); if (s >= THRESHOLD) pairs.push({ i, j, s }); }));
  pairs.sort((a, b) => b.s - a.s);
  const used = new Set<number>();
  for (const { i, j } of pairs) if (out[i] == null && !used.has(j)) { out[i] = roster[j].id; used.add(j); }
  const freeI = out.map((v, i) => (v == null ? i : -1)).filter((i) => i >= 0);
  const freeJ = roster.map((_, j) => j).filter((j) => !used.has(j));
  if (freeI.length === 1 && freeJ.length === 1) out[freeI[0]] = roster[freeJ[0]].id;
  return out;
}

export function sideScore(players: { nick: string; profileId: string | null }[], roster: RosterPlayer[]) {
  return players.reduce((acc, p) => acc + (roster.some((rp) => similarity(p, rp) >= THRESHOLD) ? 1 : 0), 0);
}
