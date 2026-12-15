import { Lock } from 'lucide-react';
import { RegisterWizard } from '@/components/register-wizard';
import { EmptyState, PageHeader, Panel } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { getSettings } from '@/server/settings';
import { getCurrentTournament } from '@/server/tournament/current';

export const metadata = { title: 'Register' };

export default async function RegisterPage() {
  const { t, f } = await getDict();
  const [s, tour] = await Promise.all([getSettings(), getCurrentTournament()]);
  const open = !!tour && s.registrationOpen && tour.status !== 'COMPLETED' && !(tour.registrationDeadline && tour.registrationDeadline < new Date());
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.register.title} lead={f(t.register.lead, { h: s.minSteamHours })} />
      <Panel frost hud className="p-5 sm:p-8">
        {open ? <RegisterWizard teamSize={s.teamSize} minHours={s.minSteamHours} freeAgents={s.features.freeAgents} /> : <EmptyState icon={<Lock className="size-8" />} title={t.register.closed} />}
      </Panel>
    </div>
  );
}
