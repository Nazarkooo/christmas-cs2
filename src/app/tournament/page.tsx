import { CalendarDays, GitBranch, Trophy } from 'lucide-react';
import type { Metadata } from 'next';
import { Bracket } from '@/components/bracket';
import { MatchRow, StandingsTable, StatusBadge } from '@/components/league';
import { Badge, EmptyState, PageHeader, Panel, SectionTitle, TeamLogo } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { fmtDate } from '@/lib/format';
import { bracketMatches, league, matchCard, sortedMatches } from '@/server/views';
import { getPrizePool } from '@/server/prizepool';
import { PrizePoolCard } from '@/components/prize-pool';

export const metadata: Metadata = { title: 'Tournament' };

export default async function TournamentPage() {
  const { t, lang } = await getDict();
  const [L, pool] = await Promise.all([league(), getPrizePool()]);
  if (!L) return <EmptyState title={t.tournament.noStages} />;
  const s = L.tournament.settings;
  const bracket = bracketMatches(L);
  const group = L.data.stages.find((x) => x.type !== 'PLAYOFF');
  const groupMatches = group ? sortedMatches(L).filter((m) => m.stageId === group.id) : [];
  const rounds = [...new Set(groupMatches.map((m) => m.round))].sort((a, b) => a - b);
  const champion = L.tournament.championTeamId ? L.teamById.get(L.tournament.championTeamId) : null;

  return (
    <div className="space-y-8">
      <PageHeader title={L.tournament.name} lead={t.tournament.formats[L.tournament.format]}>
        <StatusBadge status={L.tournament.status} />
      </PageHeader>
      <PrizePoolCard pool={pool} lang={lang} />

      {champion && (
        <Panel frost className="flex flex-wrap items-center gap-5 p-6">
          <Trophy className="size-10 text-gold" />
          <TeamLogo team={champion} size={56} />
          <div><p className="text-sm text-mute">{t.tournament.champion}</p><p className="display text-2xl font-bold text-gold">{champion.name}</p></div>
        </Panel>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Panel className="p-5 sm:p-6">
            <SectionTitle title={group?.type === 'SWISS' || L.tournament.format === 'SWISS_PLAYOFFS' ? t.tournament.swiss : t.tournament.groups} sub={L.standings?.type === 'SWISS' ? t.tournament.tieNote : L.tournament.format === 'GROUPS_PLAYOFFS' ? t.tournament.groupsNote : undefined} />
            {L.standings?.groups ? (
              <div className="space-y-6">{L.standings.groups.map((g) => <div key={g.label}><h3 className="mb-2 text-sm font-semibold text-frost">{t.tournament.group} {g.label}</h3><StandingsTable rows={g.rows} teams={L.teamById} type="ROUND_ROBIN" /></div>)}</div>
            ) : L.teams.some((x) => x.status === 'APPROVED' && x.groupLabel) && L.tournament.status !== 'ONGOING' && L.teams.filter((x) => x.status === 'APPROVED').length > 4 ? (
              <div className="grid gap-4 sm:grid-cols-2">{['A', 'B'].map((g) => <div key={g} className="tile p-4"><h3 className="mb-3 text-sm font-semibold text-frost">{t.tournament.group} {g}</h3><ul className="space-y-2">{L.teams.filter((x) => x.status === 'APPROVED' && x.groupLabel === g).map((team) => <li key={team.id} className="flex items-center gap-3"><TeamLogo team={team} size={28} />{team.name}</li>)}</ul></div>)}</div>
            ) : L.standings && L.standings.rows.length ? <StandingsTable rows={L.standings.rows} teams={L.teamById} type={L.standings.type} />
              : L.teams.filter((x) => x.status === 'APPROVED').length ? (
                <ul className="grid gap-2 sm:grid-cols-2">{L.teams.filter((x) => x.status === 'APPROVED').map((team) => <li key={team.id} className="tile flex items-center gap-3 px-3 py-2"><TeamLogo team={team} size={28} />{team.name}{team.seed && <Badge className="ml-auto">#{team.seed}</Badge>}</li>)}</ul>
              ) : <EmptyState title={t.tournament.noStages} />}
          </Panel>

          {rounds.map((r) => (
            <Panel key={r} className="p-5 sm:p-6">
              <SectionTitle title={`${t.tournament.round} ${r}`} />
              <div className="space-y-2">{groupMatches.filter((m) => m.round === r).map((m) => <MatchRow key={m.id} m={matchCard(L, m)} />)}</div>
            </Panel>
          ))}

          <Panel className="p-5 sm:p-6" id="bracket">
            <SectionTitle title={t.tournament.bracket} />
            {bracket.length ? <Bracket matches={bracket} /> : <EmptyState icon={<GitBranch className="size-7" />} title={t.tournament.bracketEmpty} />}
          </Panel>
        </div>

        <aside className="space-y-6">
          <Panel className="p-5">
            <SectionTitle title={t.tournament.format} />
            <dl className="space-y-2.5 text-sm">
              {[
                [t.tournament.format, t.tournament.formats[L.tournament.format]],
                ...(L.tournament.format === 'SWISS_PLAYOFFS' ? [[t.tournament.swiss, `${s.swissRounds} × ${t.tournament.round.toLowerCase()}, ${s.swissWinsToQualify}W / ${s.swissLossesToEliminate}L`]] : []),
                [t.tournament.qualification, String(s.qualificationSlots)],
                [t.tournament.groups, `BO${s.groupBo} / BO${s.decidingBo}`],
                [t.tournament.playoffs, `BO${s.playoffBo}`],
                [t.tournament.final, `BO${s.finalBo}`],
              ].map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-mute">{k}</dt><dd className="text-right">{v}</dd></div>)}
            </dl>
            <div className="mt-4 flex flex-wrap gap-1.5">{s.mapPool.map((m) => <Badge key={m} tone="frost">{m}</Badge>)}</div>
          </Panel>
          <Panel className="p-5">
            <SectionTitle title={t.tournament.schedule} />
            <ul className="space-y-3 text-sm">
              {[[t.tournament.deadline, L.tournament.registrationDeadline], [t.tournament.start, L.tournament.startAt], [t.tournament.playoffStart, L.tournament.playoffsAt], [t.tournament.finalDate, L.tournament.finalAt]].map(([k, d]) => (
                <li key={String(k)} className="flex items-center gap-3"><CalendarDays className="size-4 text-frost-dim" /><span className="text-mute">{String(k)}</span><span className="ml-auto">{fmtDate(d as Date | null, lang, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</span></li>
              ))}
            </ul>
          </Panel>
        </aside>
      </div>
    </div>
  );
}
