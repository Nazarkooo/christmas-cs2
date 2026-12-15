// Steam verification through the official Steam Web API (https://developer.valvesoftware.com/wiki/Steam_Web_API).
// Never fabricates data: anything that cannot be verified automatically becomes PENDING_MANUAL_REVIEW.
import { eq } from 'drizzle-orm';
import { schema, type Executor } from '@/db';

const CS2_APP_ID = 730;
const API = 'https://api.steampowered.com';

export type SteamUrl = { kind: 'id64'; value: string } | { kind: 'vanity'; value: string };

export function parseSteamUrl(input: string): SteamUrl | null {
  const s = String(input || '').trim();
  if (/^7656119\d{10}$/.test(s)) return { kind: 'id64', value: s };
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  if (!/^(www\.)?steamcommunity\.com$/i.test(u.hostname)) return null;
  const m = u.pathname.match(/^\/(profiles|id)\/([^/]+)\/?/);
  if (!m) return null;
  if (m[1] === 'profiles') return /^7656119\d{10}$/.test(m[2]) ? { kind: 'id64', value: m[2] } : null;
  return /^[A-Za-z0-9_-]{2,32}$/.test(m[2]) ? { kind: 'vanity', value: m[2].toLowerCase() } : null;
}

export function canonicalProfileUrl(p: SteamUrl) {
  return p.kind === 'id64' ? `https://steamcommunity.com/profiles/${p.value}` : `https://steamcommunity.com/id/${p.value}`;
}

export type SteamCheck = {
  status: 'VERIFIED' | 'PENDING_MANUAL_REVIEW' | 'REJECTED';
  steamId64: string | null;
  visibility: 'PUBLIC' | 'PRIVATE' | 'FRIENDS_ONLY' | 'UNKNOWN';
  cs2Minutes: number | null;
  personaName: string | null;
  avatarUrl: string | null;
  message: string;
};

type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

async function getJson(fetcher: Fetcher, url: string) {
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`Steam API HTTP ${res.status}`);
  return res.json() as Promise<Record<string, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export async function checkSteamProfile(input: string, minHours: number, opts: { apiKey?: string; fetcher?: Fetcher } = {}): Promise<SteamCheck> {
  const parsed = parseSteamUrl(input);
  const base = { steamId64: null, visibility: 'UNKNOWN' as const, cs2Minutes: null, personaName: null, avatarUrl: null };
  if (!parsed) return { ...base, status: 'REJECTED', message: 'Invalid Steam profile URL' };
  const key = opts.apiKey ?? process.env.STEAM_API_KEY;
  const fetcher: Fetcher = opts.fetcher || ((url) => fetch(url, { signal: AbortSignal.timeout(8000) }));
  let steamId64 = parsed.kind === 'id64' ? parsed.value : null;
  if (!key) {
    return { ...base, steamId64, status: 'PENDING_MANUAL_REVIEW', message: 'Steam API key is not configured; playtime must be reviewed manually' };
  }
  try {
    if (!steamId64) {
      const r = await getJson(fetcher, `${API}/ISteamUser/ResolveVanityURL/v1/?key=${key}&vanityurl=${encodeURIComponent(parsed.value)}`);
      if (r.response?.success !== 1) return { ...base, status: 'REJECTED', message: 'Steam profile not found' };
      steamId64 = String(r.response.steamid);
    }
    const s = await getJson(fetcher, `${API}/ISteamUser/GetPlayerSummaries/v2/?key=${key}&steamids=${steamId64}`);
    const player = s.response?.players?.[0];
    if (!player) return { ...base, steamId64, status: 'REJECTED', message: 'Steam profile not found' };
    const visibility = player.communityvisibilitystate === 3 ? 'PUBLIC' : player.communityvisibilitystate === 2 ? 'FRIENDS_ONLY' : 'PRIVATE';
    const common = { steamId64, visibility: visibility as SteamCheck['visibility'], personaName: player.personaname ?? null, avatarUrl: player.avatarfull ?? null };
    const g = await getJson(fetcher, `${API}/IPlayerService/GetOwnedGames/v1/?key=${key}&steamid=${steamId64}&include_played_free_games=1&appids_filter[0]=${CS2_APP_ID}`);
    const game = (g.response?.games || []).find((x: { appid: number }) => x.appid === CS2_APP_ID);
    if (!g.response || g.response.game_count === undefined) {
      return { ...common, cs2Minutes: null, status: 'PENDING_MANUAL_REVIEW', message: 'Game details are private; playtime needs manual review' };
    }
    if (!game) return { ...common, cs2Minutes: null, status: 'PENDING_MANUAL_REVIEW', message: 'CS2 not visible in the game library; needs manual review' };
    const minutes = Number(game.playtime_forever) || 0;
    if (minutes >= minHours * 60) return { ...common, cs2Minutes: minutes, status: 'VERIFIED', message: `CS2 playtime ${Math.floor(minutes / 60)} h` };
    return { ...common, cs2Minutes: minutes, status: 'REJECTED', message: `CS2 playtime ${Math.floor(minutes / 60)} h is below the ${minHours} h minimum` };
  } catch (e) {
    return { ...base, steamId64, status: 'PENDING_MANUAL_REVIEW', message: `Steam API unavailable (${(e as Error).message}); needs manual review` };
  }
}

// Persist a check into the account + verification history.
export async function recordSteamCheck(ex: Executor, accountId: string, c: SteamCheck, source: 'AUTO' | 'MANUAL', reviewerId?: string | null) {
  await ex.update(schema.steamAccounts).set({
    steamId64: c.steamId64 ?? undefined, visibility: c.visibility, cs2Minutes: c.cs2Minutes, status: c.status, statusReason: c.message,
    personaName: c.personaName ?? undefined, avatarUrl: c.avatarUrl ?? undefined, lastCheckedAt: new Date(),
  }).where(eq(schema.steamAccounts.id, accountId));
  await ex.insert(schema.steamVerifications).values({
    steamAccountId: accountId, status: c.status, source, visibility: c.visibility, cs2Minutes: c.cs2Minutes, message: c.message, reviewerId: reviewerId || null,
  });
}
