import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Crown } from 'lucide-react';
import { MatchRow, PlayerChip } from '@/components/league';
import { CaptainInvite } from '@/components/player-actions';
import { Badge, EmptyState, PageHeader, Panel, SectionTitle, Stat, TeamLogo } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { getCurrentUser } from '@/server/auth/current';
import { freeAgents } from '@/server/registration';
import { league, matchCard, teamAvgRating, teamRecord } from '@/server/views';

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t } = await getDict();
  const L = await league();
  const team = L?.data.teams.find((x) => x.id === id);
  if (!L || !team) notFound();
  const rec = teamRecord(L, team.id);
  const avg = teamAvgRating(L, team.id);
  const power = L.power.findIndex((p) => p.teamId === team.id);
  const members = team.members.filter((m) => m.active);
  const user = await getCurrentUser();
  const isCaptain = !!user?.player && team.captainId === user.player.id;
  const agents = isCaptain && L.settings.features.freeAgents ? (await freeAgents()).map((r) => ({ id: r.player.id, nickname: r.player.nickname })) : [];
  const matches = L.data.matches.filter((m) => m.teamAId === team.id || m.teamBId === team.id);
  const maps = L.data.matches.filter((m) => m.result).flatMap((m) => m.maps.filter((x) => x.source !== 'FORFEIT').map((x) => ({ x, won: (m.teamAId === team.id ? x.scoreA > x.scoreB : x.scoreB > x.scoreA), mine: m.teamAId === team.id || m.teamBId === team.id }))).filter((x) => x.mine);
  const byMap = new Map<string, { w: number; n: number }>();
  for (const { x, won } of maps) { const cur = byMap.get(x.mapName) || { w: 0, n: 0 }; cur.n++; if (won) cur.w++; byMap.set(x.mapName, cur); }

  return (
    <div className="space-y-6">
      <PageHeader title={<span className="flex items-center gap-4"><TeamLogo team={team} size={56} />{team.name}</span>}>
        <div className="flex gap-2">
          <Badge tone="frost">{team.tag}</Badge>
          {team.status !== 'APPROVED' && <Badge tone={team.status === 'DISQUALIFIED' ? 'loss' : 'gold'}>{(t.status as Record<string, string>)[team.status]}</Badge>}
        </div>
      </PageHeader>
      <Panel className="grid grid-cols-2 gap-6 p-5 sm:grid-cols-4">
        <Stat label={t.teams.record} value={`${rec.wins}–${rec.losses}`} />
        <Stat label={t.teams.avgRating} value={avg ? avg.toFixed(2) : '—'} />
        <Stat label={t.leaderboard.power} value={power >= 0 ? `#${power + 1}` : '—'} />
        <Stat label={t.stats.mapsPlayed} value={maps.length} />
      </Panel>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Panel className="p-5 sm:p-6">
          <SectionTitle title={t.teams.matches} />
          {matches.length ? <div className="space-y-2">{matches.map((m) => <MatchRow key={m.id} m={matchCard(L, m)} />)}</div> : <EmptyState title={t.matches.empty} />}
        </Panel>
        <div className="space-y-6">
          <Panel className="p-5">
            <SectionTitle title={t.teams.roster} />
            <ul className="space-y-3">
              {members.map((m) => {
                const agg = L.aggs.find((a) => a.playerId === m.playerId);
                return (
                  <li key={m.id} className="flex items-center gap-3">
                    <PlayerChip p={m.player} size={36} sub={m.role === 'SUBSTITUTE' ? t.teams.sub : m.player.fullName} />
                    {team.captainId === m.playerId && <Crown className="size-4 text-gold" aria-label={t.teams.captain} />}
                    <span className="nums ml-auto text-sm">{agg ? agg.rating.toFixed(2) : '—'}</span>
                  </li>
                );
              })}
            </ul>
            {isCaptain && agents.length > 0 && <div className="mt-5 border-t border-frost/[0.06] pt-4"><CaptainInvite teamId={team.id} agents={agents} /></div>}
          </Panel>
          {byMap.size > 0 && (
            <Panel className="p-5">
              <SectionTitle title={t.matches.mapBreakdown} />
              <ul className="space-y-2.5 text-sm">
                {[...byMap.entries()].map(([name, r]) => (
                  <li key={name}>
                    <div className="mb-1 flex justify-between"><span>{name}</span><span className="nums text-mute">{r.w}–{r.n - r.w}</span></div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-loss/30"><div className="h-full bg-win" style={{ width: `${(r.w / r.n) * 100}%` }} /></div>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <p className="text-center text-xs text-faint"><Link href="/teams" className="hover:text-snow">{t.common.back}</Link></p>
        </div>
      </div>
    </div>
  );
}
