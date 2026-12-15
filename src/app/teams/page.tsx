import Link from 'next/link';
import type { Metadata } from 'next';
import { Users } from 'lucide-react';
import { Avatar, Badge, EmptyState, LinkButton, PageHeader, Panel, RankDelta } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { league, rankingMovement, teamAvgRating, teamRecord } from '@/server/views';

export const metadata: Metadata = { title: 'Teams' };

export default async function TeamsPage() {
  const { t } = await getDict();
  const L = await league();
  if (!L) return null;
  const mv = await rankingMovement(L.tournament.id);
  const teams = L.teams.filter((x) => x.status === 'APPROVED' || x.status === 'DISQUALIFIED');
  const order = new Map(L.power.map((p, i) => [p.teamId, i]));
  teams.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
  return (
    <div>
      <PageHeader title={t.teams.title} />
      {!teams.length ? <Panel><EmptyState icon={<Users className="size-8" />} title={t.teams.empty} action={L.settings.registrationOpen && <LinkButton href="/register" variant="ghost">{t.home.register}</LinkButton>} /></Panel> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((team) => {
            const rec = teamRecord(L, team.id);
            const avg = teamAvgRating(L, team.id);
            const roster = L.players.filter((p) => p.teamId === team.id);
            const rank = mv.teams.get(team.id);
            return (
              <Link key={team.id} href={`/teams/${team.id}`} className="panel group flex flex-col p-5 transition-colors hover:border-violet/40">
                <div className="flex items-center gap-4">
                  <span className="nums grid size-16 shrink-0 place-items-center overflow-hidden rounded-[12px] border border-frost/10 bg-ink-2 text-lg font-bold text-frost">
                    {team.logoUrl ? <img src={team.logoUrl} alt="" className="size-full object-contain" /> : team.tag}
                  </span>
                  <div className="min-w-0">
                    <h2 className="display truncate text-lg font-semibold group-hover:text-violet">{team.name}</h2>
                    <div className="mt-1 flex items-center gap-2 text-sm text-mute">
                      <span className="nums">{rec.wins}–{rec.losses}</span>
                      {rank && <><span className="text-faint">#{rank.position}</span><RankDelta current={rank.position} previous={rank.previousPosition} /></>}
                      {team.status === 'DISQUALIFIED' && <Badge tone="loss">{t.status.DISQUALIFIED}</Badge>}
                    </div>
                  </div>
                </div>
                <div className="mt-5 flex -space-x-2">{roster.map((p) => <Avatar key={p.id} src={p.avatarUrl} name={p.nickname} size={32} className="ring-2 ring-ink" />)}</div>
                <div className="mt-4 flex justify-between border-t border-frost/[0.06] pt-3 text-xs text-mute">
                  <span>{t.teams.avgRating} <span className="nums text-snow">{avg ? avg.toFixed(2) : '—'}</span></span>
                  <span>{roster.map((p) => p.nickname).slice(0, 3).join(', ')}{roster.length > 3 ? '…' : ''}</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
