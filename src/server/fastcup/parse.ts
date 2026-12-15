// FastCup has no documented public API, webhooks or export endpoints (checked before building this).
// The integration therefore reads the public match statistics page (https://fastcup.net/cs2/matches/<id>/stats),
// the same page a person sees in the browser. Admins can also paste the page HTML (or use the bookmarklet)
// when FastCup blocks server-side requests, or enter statistics manually.
// The parser works with any DOM that supports querySelectorAll/getAttribute/textContent/classList.
/* eslint-disable @typescript-eslint/no-explicit-any */

export const MAP_NAMES = ['Mirage', 'Inferno', 'Dust II', 'Dust2', 'Nuke', 'Ancient', 'Anubis', 'Train', 'Overpass', 'Vertigo', 'Cache', 'Cobblestone', 'Office', 'Italy'];
const REASONS: Record<string, string> = { defuse: 'defuse', defused: 'defuse', eliminations: 'elim', elimination: 'elim', explode: 'bomb', exploded: 'bomb', bomb: 'bomb', target: 'bomb', time: 'time', timeout: 'time', saved: 'time' };

const txt = (el: any) => (el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '');
const num = (s: unknown) => { const v = parseFloat(String(s).replace('%', '').replace(',', '.')); return Number.isFinite(v) ? v : 0; };
const classes = (el: any): string[] => String(el.getAttribute('class') || '').split(/\s+/).filter(Boolean);

export type FcPlayer = {
  nick: string; profileId: string | null; k: number; d: number; a: number; adr: number; hs: number;
  fk: number; fd: number; cl: number[]; mk: number[];
};
export type FcRound = { n: number; winner: 0 | 1; reason: string; side0: 'CT' | 'T'; kills0: string[]; kills1: string[] };
export type FcMap = {
  fastcupKey: string | null; url: string | null; map: string; score: [number, number]; finished: boolean;
  sides: { players: FcPlayer[] }[]; rounds: FcRound[];
};

export function parseMatchId(url: string) { const m = String(url || '').match(/fastcup\.net\/cs2\/matches\/(\d+)/) || String(url || '').match(/matches\/(\d+)/); return m ? m[1] : null; }
export function parseMapId(url: string) { const m = String(url || '').match(/[?&]map=(\d+)/); return m ? m[1] : null; }
export function fastcupKey(url: string) { const id = parseMatchId(url); if (!id) return null; const mid = parseMapId(url); return mid ? `${id}:${mid}` : id; }
export function statsPageUrl(url: string) {
  const id = parseMatchId(url);
  if (!id) return null;
  const mapId = parseMapId(url);
  return `https://fastcup.net/cs2/matches/${id}/stats${mapId ? `?map=${mapId}` : ''}`;
}

export function seriesMaps(doc: any): { id: string; name: string; played: boolean }[] {
  const out: { id: string; name: string; played: boolean }[] = [];
  for (const a of doc.querySelectorAll('a')) {
    const href = a.getAttribute('href') || '';
    const m = href.match(/\/stats\?map=(\d+)/);
    if (!m || out.some((x) => x.id === m[1])) continue;
    const t = txt(a);
    const lead = (t.match(/^([^\d]+?)\s*\d/) || [])[1] || '';
    const name = MAP_NAMES.find((n) => new RegExp(`^${n}\\b`, 'i').test(t)) || (lead && !/огляд|зброя|дуелі|реплей|overview|weapons|duels|replay/i.test(lead) ? lead.trim() : null);
    if (name) out.push({ id: m[1], name: name === 'Dust2' ? 'Dust II' : name, played: /\d/.test(t) });
  }
  return out;
}

const profileFrom = (a: any) => { const m = (a?.getAttribute('href') || '').match(/\/cs2\/([^/?#]+)/); return m ? m[1] : null; };
const nickOf = (a: any, fallback?: string) => (a && (a.getAttribute('aria-label') || txt(a))) || fallback || '';

function parsePlayers(table: any): FcPlayer[] {
  const out: FcPlayer[] = [];
  for (const item of table.querySelectorAll('.sq-tableitem')) {
    if (item.classList.contains('sq-tableitem-header')) continue;
    const col = (g: string) => [...item.querySelectorAll(`.sq-${g}-col`)].map(txt);
    const a = item.querySelector('.sq-common-col-player a') || item.querySelector('a');
    const c = [...item.querySelectorAll('.sq-common-col')].map(txt);
    if (c.length < 8) continue;
    const ent = col('entries'), cl = col('clutches'), mk = col('multikills');
    out.push({
      nick: nickOf(a, c[0]), profileId: profileFrom(a),
      k: num(c[1]), d: num(c[2]), a: num(c[3]), adr: num(c[6]), hs: num(c[7]),
      fk: num(ent[0]), fd: num(ent[1]),
      cl: [0, 1, 2, 3, 4].map((i) => num(cl[i])), // won 1v5, 1v4, 1v3, 1v2, 1v1
      mk: [0, 1, 2, 3, 4].map((i) => num(mk[i])), // 5K, 4K, 3K, 2K, 1K
    });
  }
  return out;
}

function parseRounds(doc: any) {
  const rounds: { topWon: boolean; reason: string; topSide: 'CT' | 'T'; killsTop: string[]; killsBot: string[]; scoreTop: number; scoreBot: number }[] = [];
  for (const li of doc.querySelectorAll('.sl-roundline .sl-round')) {
    const cls = classes(li);
    const reasonCls = cls.map((c) => c.replace(/^sl-/, '')).find((c) => !['round', 'ttwon', 'ctwon', 'inverted'].includes(c)) || '';
    rounds.push({
      topWon: cls.includes('sl-ttwon'), reason: REASONS[reasonCls] || reasonCls || 'elim',
      topSide: cls.includes('sl-inverted') ? 'CT' : 'T',
      killsTop: [...li.querySelectorAll('.sl-tt a')].map((a: any) => nickOf(a)),
      killsBot: [...li.querySelectorAll('.sl-ct a')].map((a: any) => nickOf(a)),
      scoreTop: num(txt(li.querySelector('.sl-tt .sl-count'))), scoreBot: num(txt(li.querySelector('.sl-ct .sl-count'))),
    });
  }
  return rounds;
}

// Valid CS2 final score: MR12 (13 wins) or MR3 overtimes.
export function isValidScore(a: number, b: number) {
  const hi = Math.max(a, b), lo = Math.min(a, b);
  if (hi === 13) return lo <= 11;
  if (hi > 13 && (hi - 13) % 3 === 0) return lo >= hi - 4 && lo <= hi - 2;
  return false;
}

export class ParseError extends Error {}

export function parseStatsDocument(doc: any, { url }: { url?: string } = {}): FcMap {
  const tables = [...doc.querySelectorAll('.sq-table')];
  if (tables.length < 2) throw new ParseError('fastcup_no_stats_table');
  const sides = tables.slice(0, 2).map(parsePlayers);
  if (!sides[0].length || !sides[1].length) throw new ParseError('fastcup_no_players');
  const meta = doc.querySelector('meta[name="description"]');
  const desc: string = meta ? meta.getAttribute('content') || '' : '';
  const series = seriesMaps(doc);
  const mapId = url ? parseMapId(url) : null;
  if (series.length > 1 && !mapId) throw new ParseError('fastcup_series_needs_map');
  const raw = parseRounds(doc);
  let topIsFirst = true;
  if (raw.length) {
    const n0 = new Set(sides[0].map((p) => p.nick)), n1 = new Set(sides[1].map((p) => p.nick));
    let s0 = 0, s1 = 0;
    for (const r of raw) for (const k of r.killsTop) { if (n0.has(k)) s0++; if (n1.has(k)) s1++; }
    topIsFirst = s0 >= s1;
  }
  let score: [number, number] | null = null;
  if (raw.length) { const last = raw[raw.length - 1]; score = topIsFirst ? [last.scoreTop, last.scoreBot] : [last.scoreBot, last.scoreTop]; }
  const dm = desc.match(/(\d{1,2})\s*:\s*(\d{1,2})/);
  if ((!score || !isValidScore(score[0], score[1])) && dm) score = [+dm[1], +dm[2]];
  if (!score) throw new ParseError('fastcup_no_score');
  const parts = desc.split('·').map((s) => s.trim());
  let map = MAP_NAMES.find((m) => new RegExp(`\\b${m}\\b`, 'i').test(desc)) || parts[3] || 'Unknown';
  const picked = mapId && series.find((s) => s.id === mapId);
  if (picked) map = picked.name;
  if (map === 'Dust2') map = 'Dust II';
  const rounds: FcRound[] = raw.map((r, i) => ({
    n: i + 1, winner: (r.topWon === topIsFirst ? 0 : 1) as 0 | 1, reason: r.reason,
    side0: topIsFirst ? r.topSide : (r.topSide === 'CT' ? 'T' : 'CT'),
    kills0: topIsFirst ? r.killsTop : r.killsBot, kills1: topIsFirst ? r.killsBot : r.killsTop,
  }));
  const status = txt(doc.querySelector('[class*="matchInfoStatus"]'));
  const finished = status ? /заверш|finish|ended/i.test(status) : isValidScore(score[0], score[1]);
  return { fastcupKey: url ? fastcupKey(url) : null, url: url || null, map, score, finished, sides: sides.map((players) => ({ players })), rounds };
}
