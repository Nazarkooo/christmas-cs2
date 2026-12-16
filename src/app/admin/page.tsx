import Link from 'next/link';
import { desc, eq, sql } from 'drizzle-orm';
import { ActivityFeed } from '@/components/league';
import { cx, PageHeader, Panel, SectionTitle, Stat } from '@/components/ui/basic';
import { AdminAction } from '@/components/admin/kit';
import { getSettings } from '@/server/settings';
import { db, schema } from '@/db';
import { getDict } from '@/i18n/server';
import { fmtNum } from '@/lib/format';
import { adminPage, tr } from '@/server/admin-guard';

export default async function AdminOverview() {
  await adminPage();
  const { t, lang } = await getDict();
  const s = await getSettings();
  const count = async (q: Promise<{ n: number }[]>) => (await q)[0].n;
  const n = sql<number>`count(*)::int`;
  const [regs, teams, verified, pending, played, upcoming, circ, pendingRewards, activePreds, manualReview] = await Promise.all([
    count(db.select({ n }).from(schema.registrations)),
    count(db.select({ n }).from(schema.teams).where(eq(schema.teams.status, 'APPROVED'))),
    count(db.select({ n }).from(schema.steamAccounts).where(eq(schema.steamAccounts.status, 'VERIFIED'))),
    count(db.select({ n }).from(schema.registrations).where(eq(schema.registrations.status, 'PENDING'))),
    count(db.select({ n }).from(schema.matches).where(eq(schema.matches.status, 'COMPLETED'))),
    count(db.select({ n }).from(schema.matches).where(sql`${schema.matches.status} in ('UPCOMING','LIVE','POSTPONED')`)),
    db.select({ n: sql<number>`coalesce(sum(balance),0)::int` }).from(schema.wallets).then((r) => r[0].n),
    count(db.select({ n }).from(schema.rewardRedemptions).where(eq(schema.rewardRedemptions.status, 'PENDING'))),
    count(db.select({ n }).from(schema.predictions).where(eq(schema.predictions.status, 'OPEN'))),
    count(db.select({ n }).from(schema.steamAccounts).where(eq(schema.steamAccounts.status, 'PENDING_MANUAL_REVIEW'))),
  ]);
  const activity = await db.select().from(schema.activityEvents).orderBy(desc(schema.activityEvents.createdAt)).limit(12);
  const audits = await db.select().from(schema.auditLogs).orderBy(desc(schema.auditLogs.createdAt)).limit(10);
  const tiles: [string, number | string, string?][] = [
    [tr(lang, 'Registrations', 'Заявок'), regs, '/admin/registrations'], [tr(lang, 'Approved teams', 'Схвалених команд'), teams, '/admin/teams'],
    [tr(lang, 'Verified Steam', 'Steam підтверджено'), verified, '/admin/players'], [tr(lang, 'Pending approvals', 'Очікують схвалення'), pending, '/admin/registrations'],
    [tr(lang, 'Manual Steam review', 'Ручна перевірка Steam'), manualReview, '/admin/players?steam=PENDING_MANUAL_REVIEW'], [tr(lang, 'Matches played', 'Зіграно матчів'), played, '/admin/matches'],
    [tr(lang, 'Upcoming matches', 'Наступних матчів'), upcoming, '/admin/matches'], [tr(lang, 'APC in circulation', 'APC в обігу'), fmtNum(circ, lang), '/admin/economy'],
    [tr(lang, 'Pending reward requests', 'Запитів на нагороди'), pendingRewards, '/admin/rewards'], [tr(lang, 'Active predictions', 'Активних прогнозів'), activePreds, '/admin/economy'],
  ];
  return (
    <div className="space-y-6">
      <PageHeader title={t.admin.overview} />
      <Panel className={cx('flex flex-wrap items-center gap-4 p-5', s.registrationOpen ? 'border-win/40' : 'border-gold/40')}>
        <span className={cx('size-3 rounded-full', s.registrationOpen ? 'bg-win shadow-[0_0_10px_#5ee6a8]' : 'bg-gold')} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-snow">{s.registrationOpen ? tr(lang, 'Registration is open', 'Реєстрація відкрита') : tr(lang, 'Registration is closed', 'Реєстрація закрита')}</p>
          <p className="text-sm text-mute">{s.registrationOpen ? tr(lang, 'Players and spectators can sign up. The home page shows “Registration is open”.', 'Гравці й глядачі можуть реєструватися. На головній: «Реєстрація відкрита».') : tr(lang, 'Everyone can read the site, nobody can sign up. The home page shows “Registration has not started yet”.', 'Сайт можна переглядати, але зареєструватися не можна. На головній: «Реєстрація ще не розпочалась».')}</p>
        </div>
        <AdminAction action="settings.save" payload={{ registrationOpen: !s.registrationOpen }} label={s.registrationOpen ? tr(lang, 'Close registration', 'Закрити реєстрацію') : tr(lang, 'Open registration', 'Відкрити реєстрацію')} variant={s.registrationOpen ? 'danger' : 'gold'} size="md"
          confirm={s.registrationOpen ? tr(lang, 'Sign-up forms will stop accepting new players and spectators.', 'Форми реєстрації перестануть приймати нових гравців і глядачів.') : tr(lang, 'Players and spectators will be able to register right away.', 'Гравці й глядачі зможуть зареєструватися одразу.')} done="Saved" />
      </Panel>
      <Panel className={cx('flex flex-wrap items-center gap-4 p-5', s.publicRosters ? 'border-frost/15' : 'border-violet/40')}>
        <span className={cx('size-3 rounded-full', s.publicRosters ? 'bg-frost/60' : 'bg-violet shadow-[0_0_10px_#a274ff]')} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-snow">{s.publicRosters ? tr(lang, 'Teams and players are public', 'Команди й гравці видимі всім') : tr(lang, 'Teams and players are hidden from visitors', 'Команди й гравці приховані від відвідувачів')}</p>
          <p className="text-sm text-mute">{s.publicRosters ? tr(lang, 'Everyone sees registered teams, players and coin leaders.', 'Усі бачать зареєстровані команди, гравців і рейтинг коїнів.') : tr(lang, 'Visitors see the tournament as empty. You (staff) still see everything.', 'Відвідувачі бачать турнір «порожнім». Ви (організатори) бачите все.')}</p>
        </div>
        <AdminAction action="settings.save" payload={{ publicRosters: !s.publicRosters }} label={s.publicRosters ? tr(lang, 'Hide teams', 'Приховати команди') : tr(lang, 'Show teams', 'Показати команди')} variant={s.publicRosters ? 'ghost' : 'gold'} size="md" done="Saved" />
      </Panel>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {tiles.map(([l, v, href]) => <Link key={l} href={href ?? '#'} className="panel p-4 hover:border-violet/40"><Stat label={l} value={v} /></Link>)}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel className="p-5"><SectionTitle title={tr(lang, 'Latest activity', 'Остання активність')} /><ActivityFeed items={activity} /></Panel>
        <Panel className="p-5">
          <SectionTitle title={t.admin.audit} action={<Link href="/admin/audit" className="text-sm text-violet hover:underline">{t.common.seeAll}</Link>} />
          <ul className="divide-y divide-frost/[0.06] text-sm">{audits.map((a) => <li key={a.id} className="flex gap-3 py-2"><span className="font-mono text-xs text-mute">{a.action}</span><span className="truncate">{a.actorName}</span><span className="ml-auto shrink-0 text-xs text-faint">{a.createdAt.toLocaleString(lang === 'uk' ? 'uk-UA' : 'en-GB', { timeZone: 'Europe/Kyiv' })}</span></li>)}</ul>
        </Panel>
      </div>
    </div>
  );
}
