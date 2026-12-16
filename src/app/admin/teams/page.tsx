import Link from 'next/link';
import { AdminAction } from '@/components/admin/kit';
import { NoAccess } from '@/components/admin/no-access';
import { PoolBuilder } from '@/components/admin/pool-builder';
import { Badge, EmptyState, PageHeader, Panel, SectionTitle, statusTone, TeamLogo } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { adminPage, tr } from '@/server/admin-guard';
import { freeAgents } from '@/server/registration';
import { getSettings } from '@/server/settings';
import { league } from '@/server/views';

export default async function TeamsAdmin() {
  const { allowed } = await adminPage('teams.manage');
  if (!allowed) return <NoAccess />;
  const { t, lang } = await getDict();
  const L = await league();
  if (!L) return null;
  const s = await getSettings();
  const pool = await freeAgents();
  const agents = pool.map((r) => { const a = L.aggs.find((x) => x.playerId === r.player.id); return { id: r.player.id, nickname: r.player.nickname, fullName: r.player.fullName, hours: r.steam?.cs2Minutes != null ? Math.floor(r.steam.cs2Minutes / 60) : null, steam: r.steam?.status ?? 'UNVERIFIED', rating: a?.rating ?? null, maps: a?.maps ?? 0 }; });
  const teams = L.data.teams.filter((x) => x.status !== 'REJECTED');
  const unassigned = L.players.filter((p) => !p.teamId);
  return (
    <div className="space-y-6">
      <PageHeader title={t.admin.teams}>
        <AdminAction action="team.create_test" label={tr(lang, 'Create test team', 'Створити тестову команду')} size="md" done="Created"
          confirm={tr(lang, 'Creates a team of 5 test players with fake Steam ids (marked as test data) and a pending registration in Registrations. Rejecting that registration removes the team from the tournament. Approving creates real accounts and coins.', 'Створює команду з 5 тестових гравців із вигаданими Steam (позначено як тестові дані) і заявку в «Заявках». Відхилення заявки прибирає команду з турніру. Схвалення створює справжні акаунти й монети.')} />
      </PageHeader>
      <Panel className="p-5">
        <SectionTitle title={`${t.admin.freeAgents} (${agents.length})`} sub={tr(lang, 'Compare free agents and build balanced teams. Teams created here still go through registration approval.', 'Порівняйте вільних гравців і зберіть збалансовані команди. Створені тут команди все одно проходять схвалення.')} />
        {agents.length ? <PoolBuilder agents={agents} teamSize={s.teamSize} teams={teams.filter((x) => x.status !== 'DISQUALIFIED').map((x) => ({ id: x.id, name: x.name, size: x.members.filter((m) => m.active && m.role === 'STARTER').length }))} /> : <EmptyState title={t.common.none} />}
      </Panel>
      {teams.map((team) => {
        const members = team.members.filter((m) => m.active);
        return (
          <Panel key={team.id} className="p-5">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <TeamLogo team={team} size={40} />
              <Link href={`/teams/${team.id}`} className="display text-lg font-semibold hover:text-violet">{team.name}</Link>
              <Badge tone="frost">{team.tag}</Badge><Badge tone={statusTone(team.status)}>{(t.status as Record<string, string>)[team.status]}</Badge>
              {team.seed && <Badge>seed #{team.seed}</Badge>}
              <span className="ml-auto flex flex-wrap gap-1.5">
                <AdminAction action="team.update" payload={{ id: team.id }} label={t.common.edit} initial={{ name: team.name, tag: team.tag, logoUrl: team.logoUrl ?? '', captainId: team.captainId ?? '' }}
                  fields={[{ name: 'name', label: t.register.teamName }, { name: 'tag', label: t.register.tag }, { name: 'logoUrl', label: t.register.logo, type: 'image' },
                    { name: 'captainId', label: t.teams.captain, type: 'select', options: members.map((m) => ({ value: m.playerId, label: m.player.nickname })) }]} />
                {unassigned.length > 0 && <AdminAction action="team.roster" payload={{ teamId: team.id }} label={tr(lang, 'Add player', 'Додати гравця')} initial={{ add: undefined, _pid: unassigned[0].id, _role: 'STARTER' }}
                  fields={[{ name: '_pid', label: t.common.player, type: 'select', options: unassigned.map((p) => ({ value: p.id, label: `${p.nickname} (${p.fullName})` })) }, { name: '_role', label: tr(lang, 'Role', 'Роль'), type: 'select', options: [{ value: 'STARTER', label: 'Starter' }, { value: 'SUBSTITUTE', label: 'Substitute' }] }]} />}
                {team.status === 'DISQUALIFIED'
                  ? <AdminAction action="team.update" payload={{ id: team.id, status: 'APPROVED' }} label={tr(lang, 'Reinstate', 'Відновити')} fields={[{ name: 'reason', label: t.common.reason, required: true }]} initial={{ reason: '' }} />
                  : team.status === 'APPROVED' && <AdminAction action="team.update" payload={{ id: team.id, status: 'DISQUALIFIED' }} label={tr(lang, 'Disqualify', 'Дискваліфікувати')} variant="danger" fields={[{ name: 'reason', label: t.common.reason, type: 'textarea', required: true }]} initial={{ reason: '' }} />}
              </span>
            </div>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {members.map((m) => (
                <li key={m.id} className="tile flex items-center gap-2 px-3 py-2 text-sm">
                  <span className="font-medium">{m.player.nickname}</span>
                  {team.captainId === m.playerId && <Badge tone="gold">C</Badge>}{m.role === 'SUBSTITUTE' && <Badge>{t.teams.sub}</Badge>}
                  <span className="ml-auto"><AdminAction action="team.roster" payload={{ teamId: team.id }} label="✕" variant="quiet" title={tr(lang, `Remove ${m.player.nickname}`, `Прибрати ${m.player.nickname}`)} initial={{ _remove: m.playerId, reason: '' }} fields={[{ name: 'reason', label: t.common.reason, required: true }]} /></span>
                </li>
              ))}
            </ul>
          </Panel>
        );
      })}
    </div>
  );
}
