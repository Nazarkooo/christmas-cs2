import { asc, eq } from 'drizzle-orm';
import { AdminAction } from '@/components/admin/kit';
import { NoAccess } from '@/components/admin/no-access';
import { RoleEditor } from '@/components/admin/role-editor';
import { Badge, PageHeader, Panel, SectionTitle, statusTone } from '@/components/ui/basic';
import { db, schema } from '@/db';
import { getDict } from '@/i18n/server';
import { ROLES, PERMISSIONS } from '@/lib/permissions';
import { adminPage, tr } from '@/server/admin-guard';

export default async function RolesAdmin({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { user, allowed } = await adminPage('roles.manage');
  if (!allowed) return <NoAccess />;
  const { t, lang } = await getDict();
  const q = ((await searchParams).q ?? '').toLowerCase();
  const roles = await db.select().from(schema.roles).orderBy(asc(schema.roles.name));
  const users = await db.select().from(schema.users).orderBy(asc(schema.users.username));
  const links = await db.select({ userId: schema.userRoles.userId, key: schema.roles.key }).from(schema.userRoles).innerJoin(schema.roles, eq(schema.roles.id, schema.userRoles.roleId));
  const list = users.filter((u) => !q || u.username.includes(q) || u.email.includes(q));
  const staffFirst = list.sort((a, b) => Number(links.some((l) => l.userId === b.id && l.key !== 'PLAYER')) - Number(links.some((l) => l.userId === a.id && l.key !== 'PLAYER')));
  return (
    <div className="space-y-6">
      <PageHeader title={t.admin.roles}>
        <AdminAction action="user.create_staff" label={tr(lang, 'Add organiser', 'Додати організатора')} variant="primary" size="md"
          fields={[{ name: 'username', label: 'Username', required: true, hint: 'a-z, 0-9, _ .' }, { name: 'email', label: 'E-mail', type: 'email', required: true },
            { name: 'role', label: tr(lang, 'Role', 'Роль'), type: 'select', options: Object.entries(ROLES).filter(([k]) => k !== 'PLAYER').map(([k, r]) => ({ value: k, label: r.name })) }]}
          initial={{ username: '', email: '', role: 'MODERATOR' }} done="Created" />
      </PageHeader>
      <Panel className="p-5">
        <SectionTitle title={tr(lang, 'Role permissions', 'Права ролей')} />
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full min-w-[700px] text-xs">
            <thead><tr className="text-mute"><th className="py-2 text-left font-medium">Permission</th>{Object.entries(ROLES).map(([k, r]) => <th key={k} className="px-2 font-medium">{r.name}</th>)}</tr></thead>
            <tbody>{Object.entries(PERMISSIONS).map(([p, d]) => <tr key={p} className="border-t border-frost/[0.06]"><td className="py-1.5" title={d}><code>{p}</code></td>{Object.entries(ROLES).map(([k, r]) => <td key={k} className="text-center">{(r.permissions as string[]).includes(p) ? <span className="text-win">●</span> : <span className="text-faint">·</span>}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </Panel>
      <form className="flex gap-2" action="/admin/roles"><input name="q" defaultValue={q} placeholder={t.common.search} className="h-9 w-56 rounded-[10px] border border-frost/12 bg-night/60 px-3 text-sm" /><button className="h-9 rounded-[10px] border border-frost/15 px-3 text-sm">{t.common.search}</button></form>
      <Panel className="divide-y divide-frost/[0.06]">
        {staffFirst.slice(0, 200).map((u) => (
          <div key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-[200px]"><p className="font-medium">{u.username}</p><p className="text-xs text-mute">{u.email}</p></div>
            <Badge tone={statusTone(u.status)}>{(t.status as Record<string, string>)[u.status]}</Badge>
            <div className="ml-auto"><RoleEditor userId={u.id} roles={roles.map((r) => ({ key: r.key, name: r.name }))} current={links.filter((l) => l.userId === u.id).map((l) => l.key)} disabled={u.id === user.id} /></div>
          </div>
        ))}
      </Panel>
    </div>
  );
}
