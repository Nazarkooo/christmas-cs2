import type { Metadata } from 'next';
import { Users } from 'lucide-react';
import { PlayerTable } from '@/components/stats-table';
import { EmptyState, PageHeader, Panel } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { league } from '@/server/views';

export const metadata: Metadata = { title: 'Players' };

export default async function PlayersPage() {
  const { t } = await getDict();
  const L = await league();
  if (!L) return null;
  const rows = L.players.map((p) => {
    const a = L.aggs.find((x) => x.playerId === p.id);
    return { id: p.id, nickname: p.nickname, avatarUrl: p.avatarUrl, team: p.teamName ?? (p.freeAgent ? t.players.freeAgent : t.players.noTeam),
      maps: a?.maps ?? 0, rating: a?.rating ?? null, kd: a?.kd ?? null, adr: a?.adr ?? null, hs: a?.hsPct ?? null, kills: a?.kills ?? null, deaths: a?.deaths ?? null,
      assists: a?.assists ?? null, fk: a?.firstKills ?? null, clutches: a?.clutchesWon ?? null, winRate: a ? a.winRate : null };
  });
  return (
    <div>
      <PageHeader title={t.players.title} />
      <Panel className="p-3 sm:p-5">{rows.length ? <PlayerTable rows={rows} /> : <EmptyState icon={<Users className="size-8" />} title={t.players.empty} />}</Panel>
    </div>
  );
}
