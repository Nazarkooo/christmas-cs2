import type { Metadata } from 'next';
import { asc, eq } from 'drizzle-orm';
import { Gift, Snowflake } from 'lucide-react';
import { RedeemButton } from '@/components/player-actions';
import { Badge, cx, PageHeader, Panel, SectionTitle, statusTone } from '@/components/ui/basic';
import { db, schema } from '@/db';
import { getDict } from '@/i18n/server';
import { fmtDate, fmtNum } from '@/lib/format';
import { getCurrentUser } from '@/server/auth/current';
import { getSettings } from '@/server/settings';
import { eligibility } from '@/server/rewards';
import { ACHIEVEMENTS } from '@/server/stats/achievements';
import { userEconomy } from '@/server/views';

export const metadata: Metadata = { title: 'Rewards' };

export default async function RewardsPage() {
  const { t, f, lang } = await getDict();
  const user = await getCurrentUser();
  // Shop switched off: the page stays, the rewards themselves are not shown yet.
  const shopOpen = (await getSettings()).features.rewards;
  const rewards = await db.select().from(schema.rewards).where(eq(schema.rewards.active, true)).orderBy(asc(schema.rewards.sortOrder), asc(schema.rewards.price));
  const eco = user ? await userEconomy(user.id) : null;
  const balance = eco?.wallet?.balance ?? null;
  const blockers = new Map<string, string[]>();
  if (user && eco?.wallet) for (const r of rewards) blockers.set(r.id, await eligibility(user.id, r));
  const reqText = (r: (typeof rewards)[number]) => [
    r.requiredAchievementKey && f(t.rewards.req.achievement, { x: (() => { const a = ACHIEVEMENTS.find((x) => x.key === r.requiredAchievementKey); return a ? (a.hidden ? '???' : lang === 'uk' ? a.nameUk : a.nameEn) : r.requiredAchievementKey; })() }),
    r.minLevel && f(t.rewards.req.level, { x: r.minLevel }), r.maxPerUser && f(t.rewards.req.limit, { x: r.maxPerUser }),
  ].filter(Boolean) as string[];
  const groups = [{ title: t.rewards.christmas, items: rewards.filter((r) => r.christmasExclusive) }, { title: t.rewards.title, items: rewards.filter((r) => !r.christmasExclusive) }];

  return (
    <div className="space-y-8">
      <PageHeader title={t.rewards.title} lead={t.rewards.lead}>{balance != null && <span className="nums rounded-[10px] bg-gold/10 px-4 py-2 text-lg font-semibold text-gold">{fmtNum(balance, lang)} APC</span>}</PageHeader>
      {!shopOpen && (
        <Panel frost className="flex flex-col items-center gap-3 px-6 py-14 text-center">
          <Gift className="size-12 text-gold" />
          <h2 className="display text-2xl font-semibold text-snow">{t.rewards.soonTitle}</h2>
          <p className="max-w-[52ch] text-mute">{t.rewards.soonLead}</p>
        </Panel>
      )}
      {shopOpen && groups.filter((g) => g.items.length).map((g) => (
        <section key={g.title}>
          <SectionTitle title={<span className="flex items-center gap-2">{g.items[0].christmasExclusive && <Snowflake className="size-5 text-frost" />}{g.title}</span>} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {g.items.map((r) => {
              const name = lang === 'uk' ? r.nameUk : r.nameEn;
              const req = reqText(r);
              return (
                <Panel key={r.id} as="article" className={cx('flex flex-col overflow-hidden', r.christmasExclusive && 'border-frost/20')}>
                  <div className="relative aspect-[26/22] bg-ink-2">
                    {r.imageUrl ? <img src={r.imageUrl} alt="" className="size-full object-cover" loading="lazy" /> : <Gift className="absolute inset-0 m-auto size-10 text-faint" />}
                    <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                      {r.requiresApproval && <Badge tone="neutral" className="bg-night/70 backdrop-blur">{t.rewards.needsApproval}</Badge>}
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <h3 className="font-semibold">{name}</h3>
                    <p className="mt-1 flex-1 text-sm text-mute">{lang === 'uk' ? r.descUk : r.descEn}</p>
                    {req.length > 0 && <p className="mt-2 text-xs text-frost-dim">{t.rewards.requires}: {req.join(', ')}</p>}
                    <div className="mt-3 flex items-center justify-between text-sm">
                      <span className="nums text-lg font-semibold text-gold">{fmtNum(r.price, lang)} <span className="text-xs text-mute">APC</span></span>
                      <span className="text-xs text-mute">{r.stock == null ? t.rewards.unlimited : r.stock > 0 ? f(t.rewards.stock, { n: r.stock }) : t.rewards.outOfStock}</span>
                    </div>
                    <div className="mt-3"><RedeemButton reward={{ id: r.id, name, price: r.price, requiresApproval: r.requiresApproval, outOfStock: r.stock === 0 }} balance={balance} blockers={blockers.get(r.id) ?? []} /></div>
                  </div>
                </Panel>
              );
            })}
          </div>
        </section>
      ))}
      {eco && (
        <Panel className="p-5 sm:p-6">
          <SectionTitle title={t.rewards.myRedemptions} />
          {eco.redemptions.length ? (
            <ul className="divide-y divide-frost/[0.06]">
              {eco.redemptions.map(({ r, reward }) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                  <span className="font-medium">{lang === 'uk' ? reward.nameUk : reward.nameEn}</span>
                  <span className="text-xs text-faint">{fmtDate(r.createdAt, lang)}</span>
                  {r.note && <span className="text-xs text-mute">{r.note}</span>}
                  <span className="nums ml-auto text-mute">{fmtNum(r.price, lang)}</span>
                  <Badge tone={statusTone(r.status)}>{(t.status as Record<string, string>)[r.status]}</Badge>
                </li>
              ))}
            </ul>
          ) : <p className="py-4 text-center text-sm text-mute">{t.rewards.none}</p>}
        </Panel>
      )}
    </div>
  );
}
