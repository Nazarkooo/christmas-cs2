import { eq, sql } from 'drizzle-orm';
import { AdminNav } from '@/components/admin/nav';
import { db, schema } from '@/db';
import { getDict } from '@/i18n/server';
import { adminPage } from '@/server/admin-guard';
import type { Permission } from '@/lib/permissions';

export const metadata = { title: 'Admin', robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await adminPage();
  const { t } = await getDict();
  const [{ regs }] = await db.select({ regs: sql<number>`count(*)::int` }).from(schema.registrations).where(eq(schema.registrations.status, 'PENDING'));
  const [{ reds }] = await db.select({ reds: sql<number>`count(*)::int` }).from(schema.rewardRedemptions).where(eq(schema.rewardRedemptions.status, 'PENDING'));
  const all: { key: Parameters<typeof AdminNav>[0]['items'][number]['key']; href: string; label: string; p: Permission; badge?: number }[] = [
    { key: 'overview', href: '/admin', label: t.admin.overview, p: 'admin.access' },
    { key: 'registrations', href: '/admin/registrations', label: t.admin.registrations, p: 'players.view', badge: regs },
    { key: 'players', href: '/admin/players', label: t.admin.players, p: 'players.view' },
    { key: 'spectators', href: '/admin/spectators', label: t.admin.spectators, p: 'players.view' },
    { key: 'teams', href: '/admin/teams', label: t.admin.teams, p: 'teams.manage' },
    { key: 'tournament', href: '/admin/tournament', label: t.admin.tournament, p: 'tournament.manage' },
    { key: 'matches', href: '/admin/matches', label: t.admin.matches, p: 'matches.results' },
    { key: 'economy', href: '/admin/economy', label: t.admin.economy, p: 'economy.view' },
    { key: 'rewards', href: '/admin/rewards', label: t.admin.rewards, p: 'rewards.fulfil', badge: reds },
    { key: 'stats', href: '/admin/stats', label: t.admin.stats, p: 'stats.manage' },
    { key: 'settings', href: '/admin/settings', label: t.admin.settings, p: 'settings.manage' },
    { key: 'roles', href: '/admin/roles', label: t.admin.roles, p: 'roles.manage' },
    { key: 'audit', href: '/admin/audit', label: t.admin.audit, p: 'audit.view' },
  ];
  return (
    <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
      <aside className="lg:sticky lg:top-32 lg:self-start">
        <p className="mb-3 hidden px-3 text-xs text-faint lg:block">{user.username} · {user.roles.filter((r) => r !== 'PLAYER').join(', ').toLowerCase()}</p>
        <AdminNav items={all.filter((i) => user.permissions.has(i.p)).map(({ p: _p, ...i }) => i)} />
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
