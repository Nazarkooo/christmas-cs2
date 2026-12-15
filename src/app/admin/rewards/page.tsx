import { asc, desc, eq } from 'drizzle-orm';
import { AdminAction } from '@/components/admin/kit';
import { NoAccess } from '@/components/admin/no-access';
import { Badge, EmptyState, PageHeader, Panel, SectionTitle, statusTone } from '@/components/ui/basic';
import { db, schema } from '@/db';
import { getDict } from '@/i18n/server';
import { fmtDate, fmtNum } from '@/lib/format';
import { adminPage, tr } from '@/server/admin-guard';
import { ACHIEVEMENTS } from '@/server/stats/achievements';

const NEXT: Record<string, string[]> = { PENDING: ['APPROVED', 'REJECTED'], APPROVED: ['PROCESSING', 'DELIVERED', 'REJECTED'], PROCESSING: ['DELIVERED', 'REJECTED'] };

export default async function RewardsAdmin() {
  const { user, allowed } = await adminPage();
  if (!user.permissions.has('rewards.fulfil') && !user.permissions.has('rewards.manage')) return <NoAccess />;
  void allowed;
  const { t, lang } = await getDict();
  const rewards = await db.select().from(schema.rewards).orderBy(asc(schema.rewards.sortOrder));
  const reds = await db.select({ r: schema.rewardRedemptions, reward: schema.rewards, u: schema.users, p: schema.playerProfiles }).from(schema.rewardRedemptions)
    .innerJoin(schema.rewards, eq(schema.rewards.id, schema.rewardRedemptions.rewardId)).innerJoin(schema.users, eq(schema.users.id, schema.rewardRedemptions.userId))
    .leftJoin(schema.playerProfiles, eq(schema.playerProfiles.userId, schema.users.id)).orderBy(desc(schema.rewardRedemptions.createdAt)).limit(200);
  const fields = [
    { name: 'slug', label: 'Slug (a-z, 0-9, -)', required: true }, { name: 'nameEn', label: 'Name (EN)', required: true }, { name: 'nameUk', label: 'Назва (UA)', required: true },
    { name: 'descEn', label: 'Description (EN)', type: 'textarea' as const }, { name: 'descUk', label: 'Опис (UA)', type: 'textarea' as const },
    { name: 'price', label: 'Price (APC)', type: 'number' as const, required: true }, { name: 'stock', label: 'Stock (empty = unlimited)', type: 'number' as const, nullable: true },
    { name: 'imageUrl', label: 'Image', type: 'image' as const },
    { name: 'category', label: 'Category', type: 'select' as const, options: ['MERCH', 'PERK', 'CHRISTMAS', 'OTHER'].map((v) => ({ value: v, label: v })) },
    { name: 'requiresApproval', label: 'Requires admin approval', type: 'checkbox' as const }, { name: 'christmasExclusive', label: 'Christmas exclusive', type: 'checkbox' as const },
    { name: 'requiredAchievementKey', label: 'Required achievement', type: 'select' as const, options: [{ value: '', label: '—' }, ...ACHIEVEMENTS.map((a) => ({ value: a.key, label: a.nameEn }))] },
    { name: 'minLevel', label: 'Min level (optional)', type: 'number' as const, nullable: true }, { name: 'maxPerUser', label: 'Max per person (optional)', type: 'number' as const, nullable: true },
    { name: 'sortOrder', label: 'Sort order', type: 'number' as const }, { name: 'active', label: 'Active (visible in shop)', type: 'checkbox' as const },
  ];
  const toReward = (r: Partial<(typeof rewards)[number]>) => ({ slug: r.slug ?? '', nameEn: r.nameEn ?? '', nameUk: r.nameUk ?? '', descEn: r.descEn ?? '', descUk: r.descUk ?? '', price: r.price ?? 1000, stock: r.stock ?? null, imageUrl: r.imageUrl ?? '', category: r.category ?? 'MERCH',
    requiresApproval: r.requiresApproval ?? true, christmasExclusive: r.christmasExclusive ?? false, requiredAchievementKey: r.requiredAchievementKey ?? '', minLevel: r.minLevel ?? null, maxPerUser: r.maxPerUser ?? null, sortOrder: r.sortOrder ?? 50, active: r.active ?? true });
  const canManage = user.permissions.has('rewards.manage'), canFulfil = user.permissions.has('rewards.fulfil');
  return (
    <div className="space-y-6">
      <PageHeader title={t.admin.rewards} />
      {canFulfil && (
        <Panel className="p-5">
          <SectionTitle title={tr(lang, 'Redemption requests', 'Запити на обмін')} />
          {!reds.length ? <EmptyState title={t.rewards.none} /> : (
            <ul className="divide-y divide-frost/[0.06] text-sm">
              {reds.map(({ r, reward, u, p }) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <span className="font-medium">{p?.nickname ?? u.username}</span><span>{lang === 'uk' ? reward.nameUk : reward.nameEn}</span>
                  <span className="nums text-gold">{fmtNum(r.price, lang)}</span><span className="text-xs text-faint">{fmtDate(r.createdAt, lang)}</span>
                  {r.note && <span className="text-xs text-mute">{r.note}</span>}
                  <Badge tone={statusTone(r.status)} className="ml-auto">{(t.status as Record<string, string>)[r.status]}</Badge>
                  {(NEXT[r.status] ?? []).map((n) => <AdminAction key={n} action="redemption.status" payload={{ id: r.id, status: n }} label={(t.status as Record<string, string>)[n]} variant={n === 'REJECTED' ? 'danger' : n === 'APPROVED' ? 'primary' : 'ghost'}
                    fields={[{ name: 'note', label: n === 'REJECTED' ? tr(lang, 'Reason (coins are refunded)', 'Причина (монети повернуться)') : tr(lang, 'Note for the player (optional)', 'Нотатка для гравця (необов’язково)'), required: n === 'REJECTED' }]} initial={{ note: '' }} />)}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
      {canManage && (
        <Panel className="p-5">
          <SectionTitle title={tr(lang, 'Catalogue', 'Каталог')} action={<AdminAction action="reward.save" payload={{ id: null }} label={tr(lang, 'New reward', 'Нова нагорода')} variant="primary" wide fields={fields.map((f) => ({ ...f, name: f.name }))} initial={toReward({})} />} />
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rewards.map((r) => (
              <li key={r.id} className="tile flex gap-3 p-3">
                {r.imageUrl && <img src={r.imageUrl} alt="" className="size-16 rounded-md object-cover" />}
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium">{lang === 'uk' ? r.nameUk : r.nameEn}</p>
                  <p className="nums text-gold">{fmtNum(r.price, lang)} APC</p>
                  <p className="text-xs text-mute">{r.stock == null ? '∞' : `${r.stock} ${tr(lang, 'in stock', 'в наявності')}`}{r.requiresApproval ? ' · approval' : ''}{!r.active ? ' · hidden' : ''}</p>
                </div>
                <RewardEdit id={r.id} initial={toReward(r)} fields={fields} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

function RewardEdit({ id, initial, fields }: { id: string; initial: Record<string, unknown>; fields: Parameters<typeof AdminAction>[0]['fields'] }) {
  return <AdminAction action="reward.save" payload={{ id }} label="Edit" wide fields={fields} initial={initial} />;
}
