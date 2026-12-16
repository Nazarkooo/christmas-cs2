import { Lock } from 'lucide-react';
import { RegisterWizard } from '@/components/register-wizard';
import { EmptyState, PageHeader, Panel } from '@/components/ui/basic';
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
        {open ? <RegisterWizard teamSize={s.teamSize} minHours={s.minSteamHours} freeAgents={s.features.freeAgents} spectator={{ enabled: s.donations.spectatorsEnabled, min: s.donations.spectatorMin, rate: s.donations.coinsPerUah, jarUrl: s.prizePool.charityJarUrl, charityName: s.prizePool.charityName, playerMin: s.prizePool.entryFee }} /> : <EmptyState icon={<Lock className="size-8" />} title={t.register.closed} />}
      </Panel>
    </div>
  );
}
