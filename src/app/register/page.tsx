import { Lock } from 'lucide-react';
import { RegisterWizard } from '@/components/register-wizard';
import { LinkButton, PageHeader, Panel } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { getSettings } from '@/server/settings';
import { getCurrentTournament } from '@/server/tournament/current';
import { getPrizePool } from '@/server/prizepool';
import { PrizePoolCard } from '@/components/prize-pool';

export const metadata = { title: 'Register' };

export default async function RegisterPage() {
  const { t, f, lang } = await getDict();
  const [s, tour, pool] = await Promise.all([getSettings(), getCurrentTournament(), getPrizePool()]);
  const open = !!tour && s.registrationOpen && tour.status !== 'COMPLETED' && !(tour.registrationDeadline && tour.registrationDeadline < new Date());
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.register.title} lead={f(t.register.lead, { h: s.minSteamHours })} />
      <PrizePoolCard pool={pool} lang={lang} className="mb-6" />
      <Panel frost hud className="p-5 sm:p-8">
        {open ? <RegisterWizard teamSize={s.teamSize} minHours={s.minSteamHours} freeAgents={s.features.freeAgents} spectator={{ enabled: s.donations.spectatorsEnabled, min: s.donations.spectatorMin, rate: s.donations.coinsPerUah, jarUrl: s.prizePool.charityJarUrl, charityName: s.prizePool.charityName, playerMin: s.prizePool.entryFee }} /> : <div className="flex flex-col items-center gap-4 py-10 text-center"><Lock className="size-9 text-gold" aria-hidden /><h2 className="display text-2xl font-semibold text-snow">{t.register.closed}</h2><p className="max-w-[52ch] text-mute">{t.register.closedLead}</p><LinkButton href="/rules" variant="ghost">{t.home.readRules}</LinkButton></div>}
      </Panel>
    </div>
  );
}
