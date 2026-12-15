import { and, desc, eq, sql } from 'drizzle-orm';
import { AdminAction, SettingsForm } from '@/components/admin/kit';
import { NoAccess } from '@/components/admin/no-access';
import { Badge, cx, PageHeader, Panel, SectionTitle, Stat, statusTone } from '@/components/ui/basic';
import { db, schema } from '@/db';
import { getDict } from '@/i18n/server';
import { fmtDate, fmtNum } from '@/lib/format';
import { adminPage, tr } from '@/server/admin-guard';
import { getSettings } from '@/server/settings';

export default async function EconomyAdmin({ searchParams }: { searchParams: Promise<{ cat?: string; user?: string }> }) {
  const { user, allowed } = await adminPage('economy.view');
  if (!allowed) return <NoAccess />;
  const { t, lang } = await getDict();
  const sp = await searchParams;
  const s = await getSettings();
  const wallets = await db.select({ w: schema.wallets, u: schema.users, p: schema.playerProfiles }).from(schema.wallets).innerJoin(schema.users, eq(schema.users.id, schema.wallets.userId)).leftJoin(schema.playerProfiles, eq(schema.playerProfiles.userId, schema.users.id)).orderBy(desc(schema.wallets.balance));
  const conds = [sp.cat ? eq(schema.transactions.category, sp.cat as 'ADMIN_ADJUSTMENT') : undefined, sp.user ? eq(schema.wallets.userId, sp.user) : undefined].filter(Boolean);
  const txs = await db.select({ tx: schema.transactions, w: schema.wallets, u: schema.users }).from(schema.transactions).innerJoin(schema.wallets, eq(schema.wallets.id, schema.transactions.walletId)).innerJoin(schema.users, eq(schema.users.id, schema.wallets.userId))
    .where(conds.length ? and(...(conds as never[])) : undefined).orderBy(desc(schema.transactions.createdAt)).limit(150);
  const [agg] = await db.select({ circ: sql<number>`coalesce(sum(balance),0)::int`, earned: sql<number>`coalesce(sum(total_earned),0)::int`, spent: sql<number>`coalesce(sum(total_spent),0)::int` }).from(schema.wallets);
  const [preds] = await db.select({ open: sql<number>`count(*) filter (where status='OPEN')::int`, staked: sql<number>`coalesce(sum(stake) filter (where status='OPEN'),0)::int` }).from(schema.predictions);
  const [check] = await db.select({ bad: sql<number>`count(*)::int` }).from(sql`(select w.id from appex_coin_wallets w left join appex_coin_transactions t on t.wallet_id = w.id group by w.id, w.balance having coalesce(sum(t.amount),0) <> w.balance) x`);
  const canAdjust = user.permissions.has('economy.adjust'), canConf = user.permissions.has('economy.configure');
  return (
    <div className="space-y-6">
      <PageHeader title={t.admin.economy} lead={t.coins.lead} />
      <Panel className="grid grid-cols-2 gap-5 p-5 sm:grid-cols-5">
        <Stat label={tr(lang, 'In circulation', 'В обігу')} value={fmtNum(agg.circ, lang)} /><Stat label={t.coins.earned} value={fmtNum(agg.earned, lang)} /><Stat label={t.coins.spent} value={fmtNum(agg.spent, lang)} />
        <Stat label={tr(lang, 'Open predictions', 'Відкриті прогнози')} value={preds.open} sub={`${fmtNum(preds.staked, lang)} APC`} />
        <Stat label={tr(lang, 'Ledger integrity', 'Цілісність журналу')} value={check.bad === 0 ? <span className="text-win">OK</span> : <span className="text-loss">{check.bad}</span>} sub={tr(lang, 'balances = sum of transactions', 'баланс = сума транзакцій')} />
      </Panel>
      {canConf && (
        <Panel className="p-5">
          <SectionTitle title={tr(lang, 'Economy & odds settings', 'Налаштування економіки й коефіцієнтів')} sub={tr(lang, 'Starting balance applies to players approved from now on. Each player receives it exactly once.', 'Стартовий баланс діє для наступних схвалених гравців. Кожен отримує його рівно один раз.')} />
          <SettingsForm action="economy.settings" columns={3}
            initial={{ startingBalance: s.startingBalance, minStake: s.minStake, maxStake: s.maxStake, oddsMargin: s.oddsMargin, predictionsPaused: s.predictionsPaused, ...Object.fromEntries(Object.entries(s.oddsWeights).map(([k, v]) => [`w_${k}`, v])) }}
            fields={[
              { name: 'startingBalance', cast: 'number', label: tr(lang, 'Starting balance', 'Стартовий баланс'), type: 'number' }, { name: 'minStake', cast: 'number', label: tr(lang, 'Min stake', 'Мін. ставка'), type: 'number' },
              { name: 'maxStake', cast: 'number', label: tr(lang, 'Max stake', 'Макс. ставка'), type: 'number' }, { name: 'oddsMargin', cast: 'number', label: tr(lang, 'Odds margin (0.06 = 6%)', 'Маржа (0.06 = 6%)'), type: 'number', step: 0.01 },
              { name: 'predictionsPaused', label: tr(lang, 'Pause all predictions', 'Призупинити всі прогнози'), type: 'checkbox', cast: 'bool' },
              ...Object.keys(s.oddsWeights).map((k) => ({ name: `w_${k}`, label: `${tr(lang, 'Weight', 'Вага')}: ${k}`, type: 'number' as const, step: 0.1, to: `oddsWeights.${k}`, cast: 'number' as const })),
            ]} />
        </Panel>
      )}
      <div className="grid gap-6 xl:grid-cols-[1fr_1.3fr]">
        <Panel className="p-5">
          <SectionTitle title={tr(lang, 'Balances', 'Баланси')} />
          <ul className="divide-y divide-frost/[0.06] text-sm">
            {wallets.map(({ w, u, p }) => (
              <li key={w.id} className="flex items-center gap-3 py-2">
                <a href={`?user=${u.id}`} className="min-w-0 flex-1 truncate hover:text-violet">{p?.nickname ?? u.username}</a>
                <span className="nums font-semibold text-gold">{fmtNum(w.balance, lang)}</span>
                {canAdjust && <AdminAction action="economy.adjust" payload={{ userId: u.id }} label="±" fields={[{ name: 'amount', label: tr(lang, 'Amount (negative to deduct)', 'Сума (мінус — списати)'), type: 'number', required: true }, { name: 'category', label: tr(lang, 'Category', 'Категорія'), type: 'select', options: [{ value: 'ADMIN_ADJUSTMENT', label: 'Adjustment' }, { value: 'CHALLENGE_REWARD', label: 'Challenge reward' }] }, { name: 'reason', label: t.common.reason, type: 'textarea', required: true }]} initial={{ amount: 100, category: 'ADMIN_ADJUSTMENT', reason: '' }} />}
              </li>
            ))}
          </ul>
        </Panel>
        <Panel className="p-5">
          <SectionTitle title={tr(lang, 'Transaction ledger (immutable)', 'Журнал транзакцій (незмінний)')} action={
            <form className="flex gap-2"><select name="cat" defaultValue={sp.cat ?? ''} className="h-8 rounded-lg border border-frost/12 bg-night/60 px-2 text-xs"><option value="">{t.common.all}</option>{Object.entries(t.coins.categories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>{sp.user && <input type="hidden" name="user" value={sp.user} />}<button className="h-8 rounded-lg border border-frost/15 px-2 text-xs">OK</button></form>} />
          <ul className="divide-y divide-frost/[0.06] text-sm">
            {txs.map(({ tx, u }) => (
              <li key={tx.id} className="grid grid-cols-[1fr_auto] gap-x-3 py-2">
                <span className="truncate">{u.username} · {(t.coins.categories as Record<string, string>)[tx.category]}</span>
                <span className={cx('nums text-right font-semibold', tx.amount > 0 ? 'text-win' : 'text-loss')}>{tx.amount > 0 ? '+' : ''}{fmtNum(tx.amount, lang)}</span>
                <span className="truncate text-xs text-faint">{fmtDate(tx.createdAt, lang)} · {tx.reason}{tx.actorId ? ' · admin' : ''}</span>
                <span className="nums text-right text-xs text-faint">= {fmtNum(tx.balanceAfter, lang)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <p className="text-xs text-faint"><Badge tone={statusTone('VERIFIED')}>DB</Badge> {tr(lang, 'Balances are protected by database constraints: no negative balances, ledger rows cannot be edited or deleted, and every balance must equal its ledger sum.', 'Баланси захищені обмеженнями бази даних: без від’ємних балансів, записи журналу не можна змінити чи видалити, баланс завжди дорівнює сумі журналу.')}</p>
    </div>
  );
}
