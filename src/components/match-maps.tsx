'use client';
import Link from 'next/link';
import { Bomb, Clock, Scissors, Skull } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from './providers';
import { Avatar, cx, TeamLogo } from './ui/basic';
import { Tabs } from './ui/interactive';

export type ScoreRow = { playerId: string | null; nick: string; avatarUrl: string | null; sub: boolean; k: number; d: number; a: number; adr: number; hs: number; fk: number | null; cl: number | null; rating: number };
export type MapView = {
  order: number; name: string; scoreA: number; scoreB: number; source: string; fastcupUrl: string | null;
  rowsA: ScoreRow[]; rowsB: ScoreRow[]; halves: { A: number[]; B: number[] } | null;
  rounds: { n: number; winner: 'A' | 'B'; sideA: 'CT' | 'T'; reason: string }[];
};
type Team = { name: string; tag: string; logoUrl: string | null } | null;

const reasonIcon = { bomb: Bomb, defuse: Scissors, time: Clock, elim: Skull } as Record<string, typeof Bomb>;

export function MatchMaps({ maps, series, teamA, teamB }: { maps: MapView[]; series: { rowsA: ScoreRow[]; rowsB: ScoreRow[] }; teamA: Team; teamB: Team }) {
  const { t } = useI18n();
  const tabs = [...(maps.length > 1 ? [{ key: 'all', label: t.matches.filterAll }] : []), ...maps.map((m) => ({ key: String(m.order), label: `${m.name} ${m.source !== 'FORFEIT' ? `${m.scoreA}:${m.scoreB}` : ''}` }))];
  const [tab, setTab] = useState(tabs[0]?.key ?? 'all');
  const map = maps.find((m) => String(m.order) === tab);
  const rows = map ? map : { rowsA: series.rowsA, rowsB: series.rowsB };
  if (!maps.length) return <p className="py-8 text-center text-sm text-mute">{t.matches.noStats}</p>;
  return (
    <div className="space-y-5">
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {map?.source === 'FORFEIT' ? <p className="py-6 text-center text-mute">{t.matches.forfeit}</p> : (
        <>
          {[[teamA, rows.rowsA], [teamB, rows.rowsB]].map(([team, list], i) => <Scoreboard key={i} team={team as Team} rows={list as ScoreRow[]} />)}
          {map?.halves && (
            <div className="grid gap-4 md:grid-cols-[240px_1fr]">
              <div className="tile p-3 text-sm">
                <p className="mb-2 text-xs text-mute">{t.matches.halves}</p>
                <table className="w-full"><tbody>
                  {[[teamA, map.halves.A], [teamB, map.halves.B]].map(([team, h], i) => (
                    <tr key={i}><td className="truncate py-1 pr-2">{(team as Team)?.tag ?? '—'}</td>{(h as number[]).map((v, j) => (j < 2 || v > 0 || (map.halves!.A[2] + map.halves!.B[2]) > 0) && <td key={j} className="nums w-10 text-center">{v}</td>)}</tr>
                  ))}
                </tbody></table>
              </div>
              {map.rounds.length > 0 && (
                <div className="tile overflow-x-auto p-3 scrollbar-thin">
                  <p className="mb-2 text-xs text-mute">{t.matches.timeline}</p>
                  <div className="flex min-w-max gap-[3px]">
                    {map.rounds.map((r) => {
                      const Icon = reasonIcon[r.reason] ?? Skull;
                      const winnerSide = r.winner === 'A' ? r.sideA : r.sideA === 'CT' ? 'T' : 'CT';
                      return (
                        <div key={r.n} className={cx('flex flex-col items-center gap-1', r.n === 13 && 'ml-2')} title={`${r.n}: ${(r.winner === 'A' ? teamA : teamB)?.name ?? ''} — ${(t.matches.reasons as Record<string, string>)[r.reason] ?? r.reason}`}>
                          <span className={cx('grid h-6 w-5 place-items-center rounded-[4px]', r.winner === 'A' ? (winnerSide === 'CT' ? 'bg-frost/25 text-frost' : 'bg-gold/25 text-gold') : 'opacity-0')}>{r.winner === 'A' && <Icon className="size-3" />}</span>
                          <span className="nums text-[9px] text-faint">{r.n}</span>
                          <span className={cx('grid h-6 w-5 place-items-center rounded-[4px]', r.winner === 'B' ? (winnerSide === 'CT' ? 'bg-frost/25 text-frost' : 'bg-gold/25 text-gold') : 'opacity-0')}>{r.winner === 'B' && <Icon className="size-3" />}</span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-2 flex gap-4 text-[11px] text-faint"><span className="text-frost">■ CT</span><span className="text-gold">■ T</span></p>
                </div>
              )}
            </div>
          )}
          {map?.fastcupUrl && <a href={map.fastcupUrl} target="_blank" rel="noreferrer" className="inline-block text-xs text-mute hover:text-snow">FastCup</a>}
        </>
      )}
    </div>
  );
}

function Scoreboard({ team, rows }: { team: Team; rows: ScoreRow[] }) {
  const { t } = useI18n();
  const best = Math.max(...rows.map((r) => r.rating));
  return (
    <div className="overflow-x-auto scrollbar-thin">
      <table className="w-full min-w-[640px] text-sm">
        <thead><tr className="text-xs text-mute">
          <th className="py-2 text-left font-medium"><span className="flex items-center gap-2 text-snow"><TeamLogo team={team} size={22} />{team?.name}</span></th>
          {['K', 'D', 'A', '+/−', t.stats.adr, t.stats.hs, t.stats.fk, t.stats.clutches, t.stats.rating].map((h) => <th key={h} className="px-2 py-2 text-right font-medium">{h}</th>)}
        </tr></thead>
        <tbody>
          {rows.sort((a, b) => b.rating - a.rating).map((r, i) => (
            <tr key={(r.playerId ?? r.nick) + i} className="border-t border-frost/[0.06]">
              <td className="py-2">
                {r.playerId ? <Link href={`/players/${r.playerId}`} className="flex items-center gap-2 hover:text-violet"><Avatar src={r.avatarUrl} name={r.nick} size={24} />{r.nick}</Link>
                  : <span className="flex items-center gap-2 text-mute"><Avatar name={r.nick} size={24} />{r.nick}{r.sub && <span className="text-[10px]">(sub)</span>}</span>}
              </td>
              <td className="nums px-2 text-right">{r.k}</td><td className="nums px-2 text-right">{r.d}</td><td className="nums px-2 text-right text-mute">{r.a}</td>
              <td className={cx('nums px-2 text-right', r.k - r.d > 0 ? 'text-win' : r.k - r.d < 0 ? 'text-loss' : 'text-mute')}>{r.k - r.d > 0 ? '+' : ''}{r.k - r.d}</td>
              <td className="nums px-2 text-right">{Math.round(r.adr)}</td><td className="nums px-2 text-right">{Math.round(r.hs)}%</td>
              <td className="nums px-2 text-right">{r.fk ?? '—'}</td><td className="nums px-2 text-right">{r.cl ?? '—'}</td>
              <td className={cx('nums px-2 text-right font-semibold', r.rating === best && 'text-gold')}>{r.rating.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
