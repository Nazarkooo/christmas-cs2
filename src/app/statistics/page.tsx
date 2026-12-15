import Link from 'next/link';
import type { Metadata } from 'next';
import { Award, Crown } from 'lucide-react';
import { Compare } from '@/components/compare';
import { PlayerTable } from '@/components/stats-table';
import { Avatar, cx, PageHeader, Panel, SectionTitle, TeamLogo } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { league } from '@/server/views';

export const metadata: Metadata = { title: 'Statistics' };

export default async function StatisticsPage() {
  const { t, f } = await getDict();
  const L = await league();
  if (!L) return null;
  const maxMaps = Math.max(0, ...L.aggs.map((a) => a.maps));
  const minMaps = Math.max(1, Math.ceil(maxMaps * L.settings.awards.minMapsShare));
  const rows = L.aggs.map((a) => {
    const p = L.playerById.get(a.playerId)!;
    return { id: a.playerId, nickname: p?.nickname ?? '?', avatarUrl: p?.avatarUrl ?? null, team: p?.teamName ?? '—', maps: a.maps, rating: a.rating, kd: a.kd, adr: a.adr, hs: a.hsPct, kills: a.kills, deaths: a.deaths, assists: a.assists, fk: a.firstKills, clutches: a.clutchesWon, winRate: a.winRate };
  });
  const compare = L.aggs.map((a) => {
    const p = L.playerById.get(a.playerId);
    return { id: a.playerId, nickname: p?.nickname ?? '?', avatarUrl: p?.avatarUrl ?? null, team: p?.teamName ?? null,
      stats: { rating: a.rating, kd: a.kd, adr: a.adr, hs: a.hsPct, kpr: a.kpr, kills: a.kills, deaths: a.deaths, assists: a.assists, fk: a.firstKills, clutches: a.clutchesWon, aces: a.aces, maps: a.maps, winRate: a.winRate, awp: a.awpKills, utility: a.utilityDamage } };
  });
  const teamRows = L.teams.filter((x) => x.status === 'APPROVED').map((team) => {
    const ids = L.players.filter((p) => p.teamId === team.id).map((p) => p.id);
    const rs = L.rows.filter((r) => ids.includes(r.playerId));
    const maps = new Map<string, boolean>(); rs.forEach((r) => maps.set(r.mapId, r.mapWon));
    const rounds = rs.reduce((s, r) => s + r.rounds, 0);
    const pistol = L.data.matches.filter((m) => m.result && (m.teamAId === team.id || m.teamBId === team.id)).flatMap((m) => m.maps.flatMap((mp) => mp.rounds.filter((r) => r.n === 1 || r.n === 13).map((r) => r.winner === (m.teamAId === team.id ? 'A' : 'B'))));
    const sides = L.data.matches.filter((m) => m.result && (m.teamAId === team.id || m.teamBId === team.id)).flatMap((m) => m.maps.flatMap((mp) => mp.rounds.map((r) => { const mine = m.teamAId === team.id ? 'A' : 'B'; const side = mine === 'A' ? r.sideA : r.sideA === 'CT' ? 'T' : 'CT'; return { side, won: r.winner === mine }; })));
    const pctOf = (xs: boolean[]) => (xs.length ? `${Math.round((xs.filter(Boolean).length / xs.length) * 100)}%` : '—');
    return { team, maps: maps.size, mapWins: [...maps.values()].filter(Boolean).length, rating: rounds ? rs.reduce((s, r) => s + r.rating * r.rounds, 0) / rounds : null,
      pistol: pctOf(pistol), ct: pctOf(sides.filter((s) => s.side === 'CT').map((s) => s.won)), tside: pctOf(sides.filter((s) => s.side === 'T').map((s) => s.won)) };
  });
  return (
    <div className="space-y-8">
      <PageHeader title={t.stats.title} lead={t.stats.dataNote} />
      <section>
        <SectionTitle title={t.stats.awards} sub={f(t.stats.minMaps, { n: minMaps })} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {L.awards.map((aw) => {
            const top = aw.ranking[0];
            const p = top ? L.playerById.get(top.playerId) : null;
            const mvp = aw.key === 'mvp';
            return (
              <Panel key={aw.key} frost={mvp} className={cx('flex flex-col p-4', mvp && 'border-gold/40 sm:col-span-2 lg:row-span-2 lg:p-6')}>
                <div className="flex items-center gap-2 text-sm">
                  {mvp ? <Crown className="size-5 text-gold" /> : <Award className={cx('size-4', aw.available ? 'text-gold' : 'text-faint')} />}
                  <span className={cx('font-semibold', mvp && 'display text-lg')}>{t.awards[aw.key]}</span>
                </div>
                {aw.available && p ? (
                  <>
                    <Link href={`/players/${p.id}`} className={cx('mt-4 flex items-center gap-3', mvp && 'mt-6')}>
                      <Avatar src={p.avatarUrl} name={p.nickname} size={mvp ? 80 : 44} className={mvp ? 'ring-2 ring-gold/60' : ''} />
                      <span className="min-w-0"><span className={cx('block truncate font-semibold hover:text-violet', mvp && 'display text-2xl')}>{p.nickname}</span><span className="block truncate text-xs text-mute">{p.teamName}</span></span>
                    </Link>
                    <p className={cx('nums display mt-3 text-gold', mvp ? 'text-3xl font-semibold' : 'text-sm')}>{top.value}</p>
                    {aw.ranking.length > 1 && (
                      <ol className="mt-3 space-y-1 border-t border-frost/[0.06] pt-2 text-xs text-mute">
                        {aw.ranking.slice(1).map((r, i) => <li key={r.playerId} className="flex justify-between gap-2"><span className="truncate">{i + 2}. {L.playerById.get(r.playerId)?.nickname}</span><span className="nums shrink-0">{r.value}</span></li>)}
                      </ol>
                    )}
                    <p className="mt-auto pt-3 text-[11px] text-faint">{(t.awards.basis as Record<string, string>)[aw.basis ?? ''] ?? ''}</p>
                  </>
                ) : <p className="mt-4 text-sm text-mute">{(t.awards.reasons as Record<string, string>)[aw.unavailableReason ?? 'no_data']}{aw.unavailableReason === 'no_weapon_data' && <span className="mt-1 block text-xs text-faint">{t.stats.noWeaponData}</span>}</p>}
              </Panel>
            );
          })}
        </div>
      </section>
      <Panel className="p-3 sm:p-5"><SectionTitle title={t.stats.players} /><PlayerTable rows={rows} /></Panel>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel className="p-5 sm:p-6"><SectionTitle title={t.stats.compare} sub={t.stats.pickTwo} />
          <Compare players={compare} metrics={[
            { key: 'rating', label: t.stats.rating, digits: 2 }, { key: 'kd', label: t.stats.kd, digits: 2 }, { key: 'adr', label: t.stats.adr }, { key: 'kpr', label: t.stats.kpr, digits: 2 },
            { key: 'hs', label: t.stats.hs, suffix: '%' }, { key: 'kills', label: t.common.kills }, { key: 'deaths', label: t.common.deaths }, { key: 'assists', label: t.common.assists },
            { key: 'fk', label: t.stats.fk }, { key: 'clutches', label: t.stats.clutches }, { key: 'aces', label: t.stats.aces }, { key: 'maps', label: t.stats.mapsPlayed }, { key: 'winRate', label: t.stats.winRate, suffix: '%' },
          ]} />
        </Panel>
        <Panel className="p-5 sm:p-6"><SectionTitle title={t.stats.teams} />
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full min-w-[480px] text-sm">
              <thead><tr className="text-xs text-mute"><th className="py-2 text-left font-medium">{t.common.team}</th><th className="text-right font-medium">{t.stats.mapsPlayed}</th><th className="text-right font-medium">{t.stats.rating}</th><th className="text-right font-medium">{t.matches.pistol}</th><th className="text-right font-medium">CT</th><th className="text-right font-medium">T</th></tr></thead>
              <tbody>{teamRows.map((r) => (
                <tr key={r.team.id} className="border-t border-frost/[0.06]">
                  <td className="py-2"><Link href={`/teams/${r.team.id}`} className="flex items-center gap-2 hover:text-violet"><TeamLogo team={r.team} size={24} />{r.team.name}</Link></td>
                  <td className="nums text-right">{r.mapWins}/{r.maps}</td><td className="nums text-right">{r.rating?.toFixed(2) ?? '—'}</td>
                  <td className="nums text-right">{r.pistol}</td><td className="nums text-right">{r.ct}</td><td className="nums text-right">{r.tside}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
}
