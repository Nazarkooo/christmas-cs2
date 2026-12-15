import Link from 'next/link';
import type { Metadata } from 'next';
import { Swords } from 'lucide-react';
import { MatchRow } from '@/components/league';
import { cx, EmptyState, PageHeader, Panel } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { league, matchCard, sortedMatches } from '@/server/views';

export const metadata: Metadata = { title: 'Matches' };
const FILTERS = ['all', 'LIVE', 'UPCOMING', 'COMPLETED', 'POSTPONED'] as const;

export default async function MatchesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = 'all' } = await searchParams;
  const { t } = await getDict();
  const L = await league();
  if (!L) return null;
  const all = sortedMatches(L);
  const list = all.filter((m) => status === 'all' || m.status === status);
  const live = list.filter((m) => m.status === 'LIVE');
  const groups = new Map<string, typeof list>();
  for (const m of list.filter((x) => x.status !== 'LIVE')) {
    const key = m.stage?.type === 'PLAYOFF' ? t.tournament.playoffs : `${m.stage?.type === 'ROUND_ROBIN' ? t.tournament.groups : t.tournament.swiss}: ${t.tournament.round} ${m.round}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(m);
  }
  return (
    <div>
      <PageHeader title={t.matches.title}>
        <nav className="flex flex-wrap gap-1 rounded-[12px] border border-frost/[0.08] bg-night/40 p-1" aria-label="Filter">
          {FILTERS.map((f) => (
            <Link key={f} href={f === 'all' ? '/matches' : `/matches?status=${f}`} aria-current={status === f ? 'page' : undefined}
              className={cx('rounded-[9px] px-3 py-1.5 text-sm', status === f ? 'bg-violet/20 text-snow ring-1 ring-violet/40' : 'text-mute hover:text-snow')}>
              {f === 'all' ? t.matches.filterAll : (t.status as Record<string, string>)[f]} <span className="nums text-xs text-faint">{f === 'all' ? all.length : all.filter((m) => m.status === f).length}</span>
            </Link>
          ))}
        </nav>
      </PageHeader>
      {!list.length ? <Panel><EmptyState icon={<Swords className="size-8" />} title={t.matches.empty} /></Panel> : (
        <div className="space-y-6">
          {live.length > 0 && <Panel className="border-live/30 p-5"><div className="space-y-2">{live.map((m) => <MatchRow key={m.id} m={matchCard(L, m)} />)}</div></Panel>}
          {[...groups.entries()].map(([k, ms]) => (
            <section key={k}>
              <h2 className="mb-3 text-sm font-medium text-mute">{k}</h2>
              <div className="space-y-2">{ms.map((m) => <MatchRow key={m.id} m={matchCard(L, m)} />)}</div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
