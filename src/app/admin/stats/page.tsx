import Link from 'next/link';
import { desc } from 'drizzle-orm';
import { AdminAction } from '@/components/admin/kit';
import { NoAccess } from '@/components/admin/no-access';
import { Badge, PageHeader, Panel, SectionTitle } from '@/components/ui/basic';
import { db, schema } from '@/db';
import { getDict } from '@/i18n/server';
import { fmtDate } from '@/lib/format';
import { adminPage, tr } from '@/server/admin-guard';
import { league } from '@/server/views';

export default async function StatsAdmin() {
  const { allowed } = await adminPage('stats.manage');
  if (!allowed) return <NoAccess />;
  const { t, lang } = await getDict();
  const L = await league();
  const logs = await db.select().from(schema.syncLogs).orderBy(desc(schema.syncLogs.createdAt)).limit(60);
  const unlinked = L ? L.data.stats.filter((s) => !s.playerId) : [];
  return (
    <div className="space-y-6">
      <PageHeader title={t.admin.stats}>
        <AdminAction action="stats.recompute" label={tr(lang, 'Recompute awards, rankings & achievements', 'Перерахувати номінації, рейтинги й досягнення')} variant="primary" size="md" done="Recomputed" />
      </PageHeader>
      {L && (
        <Panel className="p-5">
          <SectionTitle title={tr(lang, 'Award status', 'Стан номінацій')} sub={tr(lang, 'Awards without source data stay unavailable. Enter weapon / utility numbers per player on the match page to enable them. Award rules are in Settings.', 'Номінації без даних залишаються недоступними. Внесіть дані про зброю/гранати на сторінці матчу. Правила — в Налаштуваннях.')} />
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {L.awards.map((a) => <li key={a.key} className="tile px-3 py-2 text-sm"><p className="font-medium">{t.awards[a.key]}</p>{a.available ? <p className="text-xs text-win">{L.playerById.get(a.ranking[0].playerId)?.nickname} · {a.ranking[0].value}</p> : <p className="text-xs text-faint">{(t.awards.reasons as Record<string, string>)[a.unavailableReason ?? 'no_data']}</p>}</li>)}
          </ul>
        </Panel>
      )}
      {unlinked.length > 0 && (
        <Panel className="p-5">
          <SectionTitle title={tr(lang, 'Unlinked FastCup players', 'Неприв’язані гравці FastCup')} sub={tr(lang, 'Rows without a registered player do not count. Link them on the match page (substitutes can stay unlinked).', 'Рядки без зареєстрованого гравця не враховуються. Прив’яжіть їх на сторінці матчу (заміни можна лишити).')} />
          <ul className="space-y-1 text-sm">{unlinked.map((s) => <li key={s.id}><Link href={`/admin/matches/${s.matchId}`} className="hover:text-violet">{s.sourceNick}</Link> <span className="text-xs text-faint">{s.kills}/{s.deaths}</span></li>)}</ul>
        </Panel>
      )}
      <Panel className="p-5">
        <SectionTitle title={tr(lang, 'Synchronisation history (FastCup, Steam, e-mail)', 'Історія синхронізацій (FastCup, Steam, пошта)')} />
        <ul className="divide-y divide-frost/[0.06] text-xs">
          {logs.map((l) => <li key={l.id} className="flex flex-wrap items-center gap-2 py-1.5"><Badge>{l.provider}</Badge><Badge tone={l.status === 'SUCCESS' ? 'win' : l.status === 'ERROR' ? 'loss' : l.status === 'DUPLICATE' ? 'gold' : 'neutral'}>{l.status}</Badge><span className="text-mute">{fmtDate(l.createdAt, lang)}</span>{l.matchId && <Link href={`/admin/matches/${l.matchId}`} className="text-violet">match</Link>}<span className="min-w-0 flex-1 truncate">{l.message}</span></li>)}
          {!logs.length && <li className="py-2 text-mute">—</li>}
        </ul>
      </Panel>
    </div>
  );
}
