import { desc, eq, inArray } from 'drizzle-orm';
import { AdminAction } from '@/components/admin/kit';
import { NoAccess } from '@/components/admin/no-access';
import { Badge, EmptyState, PageHeader, Panel, statusTone } from '@/components/ui/basic';
import { db, schema } from '@/db';
import { getDict } from '@/i18n/server';
import { fmtDate } from '@/lib/format';
import { adminPage, tr } from '@/server/admin-guard';
import { isPlaceholderEmail } from '@/lib/validation';

export default async function RegistrationsAdmin({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { user, allowed } = await adminPage('players.view');
  if (!allowed) return <NoAccess />;
  const { t, lang } = await getDict();
  const status = (await searchParams).status ?? 'PENDING';
  const regs = await db.select().from(schema.registrations).where(status === 'all' ? undefined : eq(schema.registrations.status, status as 'PENDING')).orderBy(desc(schema.registrations.createdAt)).limit(200);
  const teamIds = regs.map((r) => r.teamId).filter(Boolean) as string[];
  const teams = teamIds.length ? await db.select().from(schema.teams).where(inArray(schema.teams.id, teamIds)) : [];
  const members = teamIds.length ? await db.select().from(schema.teamMembers).where(inArray(schema.teamMembers.teamId, teamIds)) : [];
  const pids = [...regs.map((r) => r.playerId), ...members.map((m) => m.playerId)].filter(Boolean) as string[];
  const players = pids.length ? await db.select({ p: schema.playerProfiles, s: schema.steamAccounts }).from(schema.playerProfiles).leftJoin(schema.steamAccounts, eq(schema.steamAccounts.id, schema.playerProfiles.steamAccountId)).where(inArray(schema.playerProfiles.id, pids)) : [];
  const can = user.permissions.has('players.manage'), canSteam = user.permissions.has('steam.verify');
  const playerLine = (pid: string, captain?: boolean) => {
    const row = players.find((x) => x.p.id === pid); if (!row) return null;
    return (
      <li key={pid} className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
        <span className="font-medium">{row.p.nickname}</span>{captain && <Badge tone="gold">C</Badge>}
        <span className="text-mute">{row.p.fullName}</span><span className="text-xs text-faint">{isPlaceholderEmail(row.p.email) ? '' : row.p.email}</span>
        {row.s && <a href={row.s.profileUrl} target="_blank" rel="noreferrer" className="text-xs text-violet hover:underline">Steam</a>}
        <Badge tone={statusTone(row.s?.status ?? 'UNVERIFIED')}>{(t.status as Record<string, string>)[row.s?.status ?? 'UNVERIFIED']}{row.s?.cs2Minutes != null ? ` · ${Math.floor(row.s.cs2Minutes / 60)} h` : ''}</Badge>
        {row.s?.statusReason && <span className="w-full text-xs text-faint">{row.s.statusReason}</span>}
        {canSteam && row.s?.status !== 'VERIFIED' && (
          <span className="ml-auto flex gap-1.5">
            <AdminAction action="steam.recheck" payload={{ playerId: pid }} label={tr(lang, 'Re-check', 'Перевірити ще')} done="Checked" />
            <AdminAction action="steam.review" payload={{ playerId: pid, decision: 'VERIFIED' }} label={tr(lang, 'Verify manually', 'Підтвердити вручну')} variant="primary"
              fields={[{ name: 'hours', label: tr(lang, 'CS2 hours seen (screenshot/profile)', 'Годин CS2 (за скріном/профілем)'), type: 'number', nullable: true }, { name: 'note', label: tr(lang, 'Evidence note', 'Підстава'), type: 'textarea', required: true }]} initial={{ hours: null, note: '' }} />
            <AdminAction action="steam.review" payload={{ playerId: pid, decision: 'REJECTED', hours: null }} label={tr(lang, 'Reject Steam', 'Відхилити Steam')} variant="danger" fields={[{ name: 'note', label: t.common.reason, type: 'textarea', required: true }]} initial={{ note: '' }} />
          </span>
        )}
      </li>
    );
  };
  return (
    <div className="space-y-5">
      <PageHeader title={t.admin.registrations}>
        <div className="flex gap-1">{['PENDING', 'APPROVED', 'REJECTED', 'all'].map((s) => <a key={s} href={`?status=${s}`} className={`rounded-lg px-3 py-1.5 text-sm ${s === status ? 'bg-violet/20 text-snow' : 'text-mute'}`}>{s === 'all' ? t.common.all : (t.status as Record<string, string>)[s]}</a>)}</div>
      </PageHeader>
      {!regs.length ? <Panel><EmptyState title={t.common.none} /></Panel> : regs.map((r) => {
        const team = teams.find((x) => x.id === r.teamId);
        return (
          <Panel key={r.id} className="p-5">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge tone={r.type === 'TEAM' ? 'violet' : 'frost'}>{r.type}</Badge>
              <span className="display font-semibold">{team ? `${team.name} [${team.tag}]` : players.find((x) => x.p.id === r.playerId)?.p.nickname}</span>
              <Badge tone={statusTone(r.status)}>{(t.status as Record<string, string>)[r.status]}</Badge>
              <span className="text-xs text-faint">{fmtDate(r.createdAt, lang)}</span>
              {r.reason && <span className="text-xs text-loss">{r.reason}</span>}
              {can && r.status === 'PENDING' && (
                <span className="ml-auto flex gap-2">
                  <AdminAction action="registration.approve" payload={{ id: r.id }} label={tr(lang, 'Approve & create accounts', 'Схвалити й створити акаунти')} variant="primary" confirm={tr(lang, 'Creates accounts, grants the welcome AppexCoins once and generates activation links.', 'Створює акаунти, одноразово нараховує вітальні AppexCoins і генерує посилання для активації.')} done="Approved" />
                  <AdminAction action="registration.reject" payload={{ id: r.id }} label={tr(lang, 'Reject', 'Відхилити')} variant="danger" fields={[{ name: 'reason', label: t.common.reason, type: 'textarea', required: true }]} initial={{ reason: '' }} />
                </span>
              )}
            </div>
            <ul className="divide-y divide-frost/[0.05]">
              {r.type === 'SOLO' ? playerLine(r.playerId!) : members.filter((m) => m.teamId === r.teamId).map((m) => playerLine(m.playerId, team?.captainId === m.playerId))}
            </ul>
          </Panel>
        );
      })}
    </div>
  );
}
