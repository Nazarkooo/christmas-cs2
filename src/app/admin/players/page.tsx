import Link from 'next/link';
import { asc, eq } from 'drizzle-orm';
import { AdminAction } from '@/components/admin/kit';
import { NoAccess } from '@/components/admin/no-access';
import { Avatar, Badge, PageHeader, Panel, statusTone } from '@/components/ui/basic';
import { db, schema } from '@/db';
import { getDict } from '@/i18n/server';
import { fmtNum } from '@/lib/format';
import { adminPage, tr } from '@/server/admin-guard';
import { isPlaceholderEmail } from '@/lib/validation';
import { donationsByPlayer } from '@/server/donations';

export default async function PlayersAdmin({ searchParams }: { searchParams: Promise<{ q?: string; steam?: string; status?: string }> }) {
  const { user, allowed } = await adminPage('players.view');
  if (!allowed) return <NoAccess />;
  const { t, lang } = await getDict();
  const sp = await searchParams;
  const rows = await db.select({ p: schema.playerProfiles, s: schema.steamAccounts, u: schema.users, w: schema.wallets }).from(schema.playerProfiles)
    .leftJoin(schema.steamAccounts, eq(schema.steamAccounts.id, schema.playerProfiles.steamAccountId))
    .leftJoin(schema.users, eq(schema.users.id, schema.playerProfiles.userId))
    .leftJoin(schema.wallets, eq(schema.wallets.userId, schema.playerProfiles.userId)).orderBy(asc(schema.playerProfiles.nickname));
  const donated = await donationsByPlayer();
  const memberships = await db.select({ m: schema.teamMembers, team: schema.teams }).from(schema.teamMembers).innerJoin(schema.teams, eq(schema.teams.id, schema.teamMembers.teamId)).where(eq(schema.teamMembers.active, true));
  const q = (sp.q ?? '').toLowerCase();
  const list = rows.filter((r) => (!q || [r.p.nickname, r.p.fullName, r.p.email].some((x) => x.toLowerCase().includes(q)))
    && (!sp.steam || r.s?.status === sp.steam) && (!sp.status || (r.u?.status ?? 'NO_ACCOUNT') === sp.status));
  const can = (p: Parameters<typeof user.permissions.has>[0]) => user.permissions.has(p);
  return (
    <div className="space-y-5">
      <PageHeader title={t.admin.players}>
        {can('players.manage') && (
          <AdminAction action="player.create" label={tr(lang, 'Create player', 'Створити гравця')} variant="primary" size="md" done="Created"
            fields={[{ name: 'fullName', label: t.register.fullName, required: true }, { name: 'email', label: t.register.email, type: 'email', required: true }, { name: 'nickname', label: t.register.nickname, required: true }, { name: 'steamUrl', label: t.register.steamUrl, required: true }, { name: 'joinFreeAgents', label: t.register.freeAgents, type: 'checkbox' }]}
            initial={{ fullName: '', email: '', nickname: '', steamUrl: '', joinFreeAgents: true }} />
        )}
      </PageHeader>
      <form className="flex flex-wrap gap-2" action="/admin/players">
        <input name="q" defaultValue={sp.q} placeholder={t.common.search} className="h-9 w-56 rounded-[10px] border border-frost/12 bg-night/60 px-3 text-sm" />
        <select name="steam" defaultValue={sp.steam ?? ''} className="h-9 rounded-[10px] border border-frost/12 bg-night/60 px-2 text-sm"><option value="">Steam: {t.common.all}</option>{['VERIFIED', 'PENDING_MANUAL_REVIEW', 'REJECTED', 'UNVERIFIED'].map((s) => <option key={s} value={s}>{(t.status as Record<string, string>)[s]}</option>)}</select>
        <select name="status" defaultValue={sp.status ?? ''} className="h-9 rounded-[10px] border border-frost/12 bg-night/60 px-2 text-sm"><option value="">{t.common.status}: {t.common.all}</option>{['ACTIVE', 'PENDING_ACTIVATION', 'SUSPENDED', 'NO_ACCOUNT'].map((s) => <option key={s} value={s}>{(t.status as Record<string, string>)[s] ?? tr(lang, 'No account', 'Без акаунта')}</option>)}</select>
        <button className="h-9 rounded-[10px] border border-frost/15 px-3 text-sm">{t.common.search}</button>
        <span className="self-center text-sm text-mute">{list.length}</span>
      </form>
      <Panel className="divide-y divide-frost/[0.06]">
        {list.map(({ p, s, u, w }) => {
          const team = memberships.find((m) => m.m.playerId === p.id)?.team;
          return (
            <div key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <Avatar src={p.avatarUrl} name={p.nickname} size={34} />
              <div className="min-w-0">
                <Link href={`/players/${p.id}`} className="font-medium hover:text-violet">{p.nickname}</Link>
                <p className="truncate text-xs text-mute">{p.fullName}{p.discord ? <span className="text-violet"> · Discord @{p.discord}</span> : <span className="text-loss"> · {tr(lang, 'no Discord', 'без Discord')}</span>}{p.telegram ? <a href={`https://t.me/${p.telegram}`} target="_blank" rel="noreferrer" className="text-frost hover:underline"> · TG @{p.telegram}</a> : <span className="text-loss"> · {tr(lang, 'no Telegram', 'без Telegram')}</span>}{isPlaceholderEmail(p.email) ? '' : ` · ${p.email}`}{team ? ` · ${team.name}` : p.freeAgent ? ` · ${t.players.freeAgent}` : ''}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone={statusTone(s?.status ?? 'UNVERIFIED')}>Steam {s?.cs2Minutes != null ? `${Math.floor(s.cs2Minutes / 60)} h` : (t.status as Record<string, string>)[s?.status ?? 'UNVERIFIED']}</Badge>
                {u ? <Badge tone={statusTone(u.status)}>{(t.status as Record<string, string>)[u.status]}</Badge> : <Badge>{tr(lang, 'No account', 'Без акаунта')}</Badge>}
                {w && <Badge tone="gold">{fmtNum(w.balance, lang)} APC</Badge>}
                <Badge tone={p.entryFeePaid ? 'win' : 'loss'}>{(donated.get(p.id) ?? 0) > 0 ? `${tr(lang, 'Donated', 'Внесок')} ${fmtNum(donated.get(p.id) ?? 0, lang)} ₴` : tr(lang, 'No entry fee', 'Без внеску')}</Badge>
              </div>
              <div className="ml-auto flex flex-wrap gap-1.5">
                {can('players.manage') && <AdminAction action="player.update" payload={{ id: p.id }} label={t.common.edit} initial={{ fullName: p.fullName, nickname: p.nickname, discord: p.discord ?? '', telegram: p.telegram ?? '', email: p.email, avatarUrl: p.avatarUrl ?? '', freeAgent: p.freeAgent }}
                  fields={[{ name: 'fullName', label: t.register.fullName }, { name: 'nickname', label: t.register.nickname }, { name: 'discord', label: t.register.discord }, { name: 'telegram', label: t.register.telegram }, { name: 'email', label: t.register.email, type: 'email' }, { name: 'avatarUrl', label: t.register.avatar, type: 'image' }, { name: 'freeAgent', label: t.players.freeAgent, type: 'checkbox' }]} />}
                {can('players.manage') && <AdminAction action="donation.record" payload={{ playerId: p.id }} label={tr(lang, '+ Donation', '+ Внесок')} variant={p.entryFeePaid ? 'ghost' : 'gold'} title={tr(lang, `Donation from ${p.nickname} (prize pool)`, `Внесок від ${p.nickname} (призовий фонд)`)}
                  fields={[{ name: 'amount', label: tr(lang, 'Amount, UAH (from the jar)', 'Сума, ₴ (з банки)'), type: 'number', required: true, hint: tr(lang, 'Coins are credited automatically: ×2 per hryvnia', 'Коїни нарахуються самі: ×2 за гривню') }, { name: 'note', label: tr(lang, 'Note (e.g. comment from the jar)', 'Нотатка (напр. коментар з банки)') }]} initial={{ amount: 500, note: '' }} />}
                {can('steam.verify') && s && <AdminAction action="steam.recheck" payload={{ playerId: p.id }} label="Steam ↻" done="Checked" />}
                {can('steam.verify') && s && s.status !== 'VERIFIED' && <AdminAction action="steam.review" payload={{ playerId: p.id, decision: 'VERIFIED' }} label={tr(lang, 'Verify', 'Підтвердити')} fields={[{ name: 'hours', label: tr(lang, 'CS2 hours seen', 'Годин CS2'), type: 'number', nullable: true }, { name: 'note', label: tr(lang, 'Evidence note', 'Підстава'), type: 'textarea', required: true }]} initial={{ hours: null, note: '' }} />}
                {u && can('players.reset_password') && <AdminAction action="user.reset_link" payload={{ userId: u.id }} label={u.passwordHash ? tr(lang, 'Reset link', 'Скидання пароля') : tr(lang, 'Activation link', 'Посилання активації')} confirm={tr(lang, 'Generates a new one-time link. Previous links stop working.', 'Створює нове одноразове посилання. Попередні перестають працювати.')} />}
                {u && can('economy.adjust') && <AdminAction action="economy.adjust" payload={{ userId: u.id }} label="± APC" fields={[{ name: 'amount', label: tr(lang, 'Amount (negative to deduct)', 'Сума (мінус — списати)'), type: 'number', required: true }, { name: 'category', label: tr(lang, 'Category', 'Категорія'), type: 'select', options: [{ value: 'ADMIN_ADJUSTMENT', label: 'Adjustment' }, { value: 'CHALLENGE_REWARD', label: 'Challenge reward' }] }, { name: 'reason', label: t.common.reason, type: 'textarea', required: true }]} initial={{ amount: 100, reason: '', category: 'ADMIN_ADJUSTMENT' }} />}
                {u && can('players.manage') && u.id !== user.id && (u.status === 'SUSPENDED'
                  ? <AdminAction action="user.status" payload={{ userId: u.id, status: 'ACTIVE' }} label={tr(lang, 'Unsuspend', 'Розблокувати')} fields={[{ name: 'reason', label: t.common.reason, required: true }]} initial={{ reason: '' }} />
                  : <AdminAction action="user.status" payload={{ userId: u.id, status: 'SUSPENDED' }} label={tr(lang, 'Suspend', 'Заблокувати')} variant="danger" fields={[{ name: 'reason', label: t.common.reason, type: 'textarea', required: true }]} initial={{ reason: '' }} />)}
              </div>
            </div>
          );
        })}
      </Panel>
    </div>
  );
}
