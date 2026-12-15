import Link from 'next/link';
import { NoAccess } from '@/components/admin/no-access';
import { matchTitle, StatusBadge } from '@/components/league';
import { Badge, EmptyState, PageHeader, Panel, TeamLogo } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { fmtDate } from '@/lib/format';
import { adminPage } from '@/server/admin-guard';
import { league, matchCard, sortedMatches } from '@/server/views';

export default async function MatchesAdmin() {
  const { allowed } = await adminPage('matches.results');
  if (!allowed) return <NoAccess />;
  const { t, lang } = await getDict();
  const L = await league();
  if (!L) return null;
  const list = sortedMatches(L).map((m) => matchCard(L, m));
  const open = list.filter((m) => m.status !== 'COMPLETED' && m.status !== 'CANCELLED');
  const closed = list.filter((m) => m.status === 'COMPLETED' || m.status === 'CANCELLED');
  const row = (m: (typeof list)[number]) => (
    <Link key={m.id} href={`/admin/matches/${m.id}`} className="tile flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm hover:border-violet/40">
      <span className="w-40 text-xs text-mute">{matchTitle(m, t)}</span>
      <TeamLogo team={m.teamA} size={22} /><span className="font-medium">{m.teamA?.name ?? 'TBD'}</span>
      <span className="nums text-mute">{m.mapsA}:{m.mapsB}</span>
      <span className="font-medium">{m.teamB?.name ?? 'TBD'}</span><TeamLogo team={m.teamB} size={22} />
      <span className="ml-auto flex items-center gap-2"><span className="text-xs text-faint">{fmtDate(m.scheduledAt, lang)}</span><Badge>BO{m.bo}</Badge><Badge tone="frost">{m.maps.length} maps</Badge><StatusBadge status={m.status} /></span>
    </Link>
  );
  return (
    <div className="space-y-6">
      <PageHeader title={t.admin.matches} />
      {!list.length ? <Panel><EmptyState title={t.matches.empty}>Generate Swiss pairings or start the tournament first.</EmptyState></Panel> : (
        <>
          <Panel className="space-y-2 p-4">{open.map(row)}{!open.length && <p className="text-sm text-mute">—</p>}</Panel>
          <Panel className="space-y-2 p-4">{closed.map(row)}</Panel>
        </>
      )}
    </div>
  );
}
