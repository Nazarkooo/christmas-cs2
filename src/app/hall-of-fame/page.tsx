import Link from 'next/link';
import type { Metadata } from 'next';
import { Award, Trophy } from 'lucide-react';
import { Avatar, EmptyState, LinkButton, PageHeader, Panel, SectionTitle, TeamLogo } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { hallOfFame } from '@/server/views';

export const metadata: Metadata = { title: 'Hall of Fame' };

export default async function HallOfFamePage() {
  const { t, f } = await getDict();
  const editions = await hallOfFame();
  return (
    <div className="space-y-8">
      <PageHeader title={t.hof.title} lead={t.hof.lead}><LinkButton href="/recap" variant="ghost">{t.hof.recap}</LinkButton></PageHeader>
      {!editions.length ? <Panel><EmptyState icon={<Trophy className="size-9 text-gold" />} title={t.hof.empty} /></Panel> : editions.map((e) => (
        <Panel key={e.tournament.id} frost className="p-6 sm:p-8">
          <SectionTitle title={<span>{e.tournament.name} <span className="text-mute">· {f(t.hof.edition, { n: e.tournament.edition })}</span></span>} />
          <div className="grid gap-4 sm:grid-cols-3">
            {[[t.hof.champion, e.champion, 'text-gold'], [t.hof.runnerUp, e.runnerUp, 'text-frost'], [t.hof.third, e.third, 'text-[#c98a5a]']].map(([label, team, color], i) => team && (
              <div key={i} className="tile flex items-center gap-4 p-4">
                <Trophy className={`size-8 ${color}`} />
                <TeamLogo team={team as { name: string; tag: string; logoUrl: string | null }} size={44} />
                <div><p className="text-xs text-mute">{label as string}</p><p className="display font-semibold">{(team as { name: string }).name}</p></div>
              </div>
            ))}
          </div>
          {e.awards.length > 0 && (
            <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {e.awards.map((a) => (
                <li key={a.key} className="tile p-3">
                  <p className="flex items-center gap-1.5 text-xs text-mute"><Award className="size-3.5 text-gold" />{(t.awards as Record<string, unknown>)[a.key] as string}</p>
                  <Link href={`/players/${a.player.id}`} className="mt-2 flex items-center gap-2 hover:text-violet"><Avatar src={a.player.avatarUrl} name={a.player.nickname} size={28} /><span className="truncate font-medium">{a.player.nickname}</span></Link>
                  <p className="nums mt-1 text-xs text-gold">{a.value}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      ))}
    </div>
  );
}
