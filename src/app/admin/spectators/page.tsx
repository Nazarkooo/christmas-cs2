import { HeartHandshake } from 'lucide-react';
import { AdminAction } from '@/components/admin/kit';
import { NoAccess } from '@/components/admin/no-access';
import { Avatar, Badge, EmptyState, PageHeader, Panel, SectionTitle, Stat, statusTone } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { fmtDate, fmtNum } from '@/lib/format';
import { adminPage, tr } from '@/server/admin-guard';
import { donationTotals, spectatorsList } from '@/server/donations';
import { getSettings } from '@/server/settings';

export default async function SpectatorsAdmin() {
  const { allowed } = await adminPage('players.view');
  if (!allowed) return <NoAccess />;
  const { t, lang } = await getDict();
  const [list, totals, s] = await Promise.all([spectatorsList(), donationTotals(), getSettings()]);
  return (
    <div className="space-y-6">
      <PageHeader title={tr(lang, 'Spectators', 'Глядачі')} lead={tr(lang, `Spectators donate from ${s.donations.spectatorMin} UAH to the charity jar (${s.prizePool.charityName}). Find the donation in monobank by the full name in the comment, enter the amount — coins (×${s.donations.coinsPerUah}) are credited automatically.`, `Глядачі донатять від ${s.donations.spectatorMin} ₴ у благодійну банку («${s.prizePool.charityName}»). Знайдіть донат у monobank за ім’ям у коментарі, впишіть суму — коїни (×${s.donations.coinsPerUah}) нарахуються самі.`)} />
      <Panel frost className="grid grid-cols-2 gap-6 p-6 sm:grid-cols-4">
        <Stat label={tr(lang, 'Spectators', 'Глядачів')} value={list.length} />
        <Stat label={tr(lang, 'Donated', 'Задонатили')} value={totals.spectators.people} />
        <Stat label={tr(lang, 'For charity', 'На благодійність')} value={`${fmtNum(totals.spectators.total, lang)} ₴`} />
        <Stat label={tr(lang, 'Players → prize pool', 'Гравці → призовий')} value={`${fmtNum(totals.players.total, lang)} ₴`} />
      </Panel>
      <Panel className="p-5">
        <SectionTitle title={tr(lang, 'All spectators', 'Усі глядачі')} />
        {!list.length ? <EmptyState icon={<HeartHandshake className="size-8" />} title={tr(lang, 'No spectators yet', 'Поки немає глядачів')} /> : (
          <ul className="divide-y divide-frost/[0.06]">
            {list.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-3 py-3">
                <Avatar name={u.username} size={36} />
                <div className="min-w-0 flex-1"><p className="font-medium">{u.username}</p><p className="truncate text-xs text-mute">{u.displayName}{u.telegram ? <> · <a href={`https://t.me/${u.telegram}`} target="_blank" rel="noreferrer" className="text-frost hover:underline">TG @{u.telegram}</a></> : ''} · {fmtDate(u.createdAt, lang)}</p></div>
                <Badge tone={u.donated ? 'win' : 'loss'}>{u.donated ? `${fmtNum(u.donated, lang)} ₴` : tr(lang, 'No donation yet', 'Ще без донату')}</Badge>
                <Badge tone="gold">{fmtNum(u.balance, lang)} APC</Badge>
                <Badge tone={statusTone(u.status)}>{(t.status as Record<string, string>)[u.status]}</Badge>
                <AdminAction action="donation.record" payload={{ userId: u.id }} label={tr(lang, '+ Donation', '+ Донат')} variant={u.donated ? 'ghost' : 'gold'} title={tr(lang, `Donation from ${u.displayName}`, `Донат від ${u.displayName}`)}
                  fields={[{ name: 'amount', label: tr(lang, 'Amount, UAH', 'Сума, ₴'), type: 'number', required: true, hint: tr(lang, `Coins: ×${s.donations.coinsPerUah}`, `Коїни: ×${s.donations.coinsPerUah}`) }, { name: 'note', label: tr(lang, 'Note', 'Нотатка') }]} initial={{ amount: s.donations.spectatorMin, note: '' }} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
