import Link from 'next/link';
import type { Metadata } from 'next';
import { Crown, Medal } from 'lucide-react';
import { Avatar, cx, EmptyState, PageHeader, Panel, RankDelta, SectionTitle, TeamLogo } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { fmtNum } from '@/lib/format';
import { aggsForPeriod, coinLeaders, league, predictionAccuracyLeaders, rankingMovement } from '@/server/views';

export const metadata: Metadata = { title: 'Leaderboard' };
const BOARDS = ['overall', 'mvp', 'kills', 'kd', 'adr', 'awp', 'rifle', 'pistol', 'hs', 'clutch', 'deaths', 'coins', 'accuracy'] as const;
type Board = (typeof BOARDS)[number];
const PERIODS = ['all', 'last', 'week'] as const;

export default async function LeaderboardPage({ searchParams }: { searchParams: Promise<{ board?: string; period?: string; q?: string }> }) {
  const sp = await searchParams;
  const board: Board = (BOARDS as readonly string[]).includes(sp.board ?? '') ? (sp.board as Board) : 'overall';
  const period = (PERIODS as readonly string[]).includes(sp.period ?? '') ? (sp.period as (typeof PERIODS)[number]) : 'all';
  const q = (sp.q ?? '').trim().toLowerCase();
  const { t, lang } = await getDict();
  const L = await league();
  if (!L) return null;
  const mv = await rankingMovement(L.tournament.id);
  const aggs = aggsForPeriod(L, period);
  const maxMaps = Math.max(0, ...aggs.map((a) => a.maps));
  const minMaps = Math.max(1, Math.ceil(maxMaps * L.settings.awards.minMapsShare));
  type Entry = { id: string; nickname: string; avatarUrl: string | null; team: string | null; value: number; display: string; href: string };
  let entries: Entry[] = [];
  const fromAggs = (f: (a: (typeof aggs)[number]) => number | null, d: (v: number) => string, pool = aggs) => pool.flatMap((a) => {
    const v = f(a); const p = L.playerById.get(a.playerId);
    return v == null || !p ? [] : [{ id: a.playerId, nickname: p.nickname, avatarUrl: p.avatarUrl, team: p.teamName, value: v, display: d(v), href: `/players/${a.playerId}` }];
  }).sort((x, y) => y.value - x.value);
  const qualified = aggs.filter((a) => a.maps >= minMaps);
  const mvpCount = (id: string) => L.data.matches.filter((m) => m.result && m.mvpPlayerId === id && (period === 'all' || aggs.some((a) => a.playerId === id))).length;
  switch (board) {
    case 'overall': entries = fromAggs((a) => a.rating, (v) => v.toFixed(2), qualified); break;
    case 'mvp': entries = fromAggs((a) => mvpCount(a.playerId) || null, String); break;
    case 'kills': entries = fromAggs((a) => a.kills, String); break;
    case 'kd': entries = fromAggs((a) => a.kd, (v) => v.toFixed(2), qualified); break;
    case 'adr': entries = fromAggs((a) => a.adr, String, qualified); break;
    case 'awp': entries = fromAggs((a) => a.awpKills, String); break;
    case 'rifle': entries = fromAggs((a) => a.rifleKills, String); break;
    case 'pistol': entries = fromAggs((a) => a.pistolKills, String); break;
    case 'hs': entries = fromAggs((a) => (a.kills >= L.settings.awards.headshotMinKills ? a.hsPct : null), (v) => `${v}%`); break;
    case 'clutch': entries = fromAggs((a) => a.clutchesWon, String); break;
    case 'deaths': entries = fromAggs((a) => a.deaths, String); break;
    case 'coins': entries = (await coinLeaders()).map((c) => ({ id: c.playerId, nickname: c.nickname, avatarUrl: c.avatarUrl, team: L.playerById.get(c.playerId)?.teamName ?? null, value: c.balance, display: fmtNum(c.balance, lang), href: `/players/${c.playerId}` })); break;
    case 'accuracy': entries = (await predictionAccuracyLeaders()).filter((r) => r.player).map((r) => ({ id: r.player!.id, nickname: r.player!.nickname, avatarUrl: r.player!.avatarUrl, team: L.playerById.get(r.player!.id)?.teamName ?? null, value: r.acc, display: `${r.acc}% (${r.won}/${r.settled})`, href: `/players/${r.player!.id}` })); break;
  }
  if (q) entries = entries.filter((e) => e.nickname.toLowerCase().includes(q) || (e.team ?? '').toLowerCase().includes(q));
  const podium = q ? [] : entries.slice(0, 3);
  const href = (patch: Record<string, string>) => `/leaderboard?${new URLSearchParams({ board, period, ...(q ? { q } : {}), ...patch })}`;
  const timeBased = board !== 'coins' && board !== 'accuracy';

  return (
    <div className="space-y-6">
      <PageHeader title={t.leaderboard.title} />
      <div className="flex flex-col gap-3">
        <nav className="flex gap-1 overflow-x-auto scrollbar-thin rounded-[12px] border border-frost/[0.08] bg-night/40 p-1" aria-label={t.leaderboard.title}>
          {BOARDS.map((b) => <Link key={b} href={href({ board: b })} aria-current={board === b ? 'page' : undefined} className={cx('shrink-0 rounded-[9px] px-3 py-1.5 text-sm', board === b ? 'bg-violet/20 text-snow ring-1 ring-violet/40' : 'text-mute hover:text-snow')}>{t.leaderboard.boards[b]}</Link>)}
        </nav>
        <form className="flex flex-wrap items-center gap-2" action="/leaderboard">
          <input type="hidden" name="board" value={board} />
          {timeBased && (
            <select name="period" defaultValue={period} className="h-9 rounded-[10px] border border-frost/12 bg-night/60 px-3 text-sm" aria-label={t.leaderboard.period}>
              {PERIODS.map((p) => <option key={p} value={p}>{t.leaderboard.periods[p]}</option>)}
            </select>
          )}
          <input name="q" defaultValue={sp.q ?? ''} placeholder={t.common.search} className="h-9 w-48 rounded-[10px] border border-frost/12 bg-night/60 px-3 text-sm" aria-label={t.common.search} />
          <button className="h-9 rounded-[10px] border border-frost/15 px-3 text-sm hover:bg-white/5">{t.common.search}</button>
        </form>
      </div>

      {!entries.length ? <Panel><EmptyState icon={<Medal className="size-8" />} title={t.leaderboard.empty}>{['awp', 'rifle', 'pistol'].includes(board) ? t.stats.noWeaponData : null}</EmptyState></Panel> : (
        <>
          {podium.length === 3 && (
            <div className="grid grid-cols-3 items-end gap-3 sm:gap-5">
              {[podium[1], podium[0], podium[2]].map((e, i) => {
                const place = [2, 1, 3][i];
                return (
                  <Link key={e.id} href={e.href} className={cx('panel flex flex-col items-center px-2 pb-5 text-center transition-transform hover:-translate-y-1', place === 1 ? 'border-gold/40 pt-8 sm:pb-8' : 'pt-6')}>
                    <div className="relative">
                      <Avatar src={e.avatarUrl} name={e.nickname} size={place === 1 ? 84 : 64} className={place === 1 ? 'ring-2 ring-gold/70' : place === 2 ? 'ring-2 ring-frost/50' : 'ring-2 ring-[#c98a5a]/60'} />
                      {place === 1 && <Crown className="absolute -top-4 left-1/2 size-6 -translate-x-1/2 text-gold" />}
                    </div>
                    <span className="nums mt-3 text-xs text-mute">#{place}</span>
                    <span className="display mt-1 max-w-full truncate font-semibold sm:text-lg">{e.nickname}</span>
                    <span className="max-w-full truncate text-xs text-mute">{e.team ?? '—'}</span>
                    <span className={cx('nums display mt-2 text-xl font-semibold', place === 1 ? 'text-gold' : 'text-snow')}>{e.display}</span>
                  </Link>
                );
              })}
            </div>
          )}
          <Panel className="p-2 sm:p-4">
            <ol>
              {entries.map((e, i) => {
                const r = mv.players.get(e.id);
                return (
                  <li key={e.id} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-white/[0.02]">
                    <span className={cx('nums w-7 text-right text-sm', i < 3 ? 'text-gold' : 'text-faint')}>{i + 1}</span>
                    <span className="w-8">{board === 'overall' && period === 'all' && r ? <RankDelta current={r.position} previous={r.previousPosition} /> : null}</span>
                    <Link href={e.href} className="flex min-w-0 items-center gap-2.5 hover:text-violet"><Avatar src={e.avatarUrl} name={e.nickname} size={30} /><span className="truncate font-medium">{e.nickname}</span></Link>
                    <span className="hidden truncate text-sm text-mute sm:inline">{e.team}</span>
                    <span className="nums ml-auto font-semibold">{e.display}</span>
                  </li>
                );
              })}
            </ol>
          </Panel>
        </>
      )}

      <Panel className="p-5 sm:p-6">
        <SectionTitle title={t.leaderboard.power} />
        {L.power.length ? (
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full min-w-[520px] text-sm">
              <thead><tr className="text-xs text-mute"><th className="w-10 py-2 text-left font-medium">#</th><th className="w-10" /><th className="py-2 text-left font-medium">{t.common.team}</th><th className="text-right font-medium">{t.leaderboard.winRate}</th><th className="text-center font-medium">{t.leaderboard.recent}</th><th className="text-right font-medium">{t.leaderboard.score}</th></tr></thead>
              <tbody>
                {L.power.map((p, i) => {
                  const team = L.teamById.get(p.teamId)!; const r = mv.teams.get(p.teamId);
                  return (
                    <tr key={p.teamId} className="border-t border-frost/[0.06]">
                      <td className="nums py-2.5 text-mute">{i + 1}</td>
                      <td>{r && <RankDelta current={r.position} previous={r.previousPosition} />}</td>
                      <td><Link href={`/teams/${team.id}`} className="flex items-center gap-2.5 hover:text-violet"><TeamLogo team={team} size={26} />{team.name}</Link></td>
                      <td className="nums text-right">{p.played ? `${Math.round((p.wins / p.played) * 100)}%` : '—'}</td>
                      <td className="text-center"><span className="inline-flex gap-1">{p.recent.map((w, j) => <span key={j} className={cx('size-2 rounded-full', w ? 'bg-win' : 'bg-loss')} title={w ? 'W' : 'L'} />)}</span></td>
                      <td className="nums text-right font-semibold">{p.score.toFixed(1)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <EmptyState title={t.teams.empty} />}
      </Panel>
    </div>
  );
}
