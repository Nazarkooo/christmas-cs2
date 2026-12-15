// Playoff bracket: one column per round, matches placed by bracket slot so connectors line up.
import Link from 'next/link';
import { Trophy } from 'lucide-react';
import { getDict } from '@/i18n/server';
import { fmtDate } from '@/lib/format';
import type { MatchCard } from '@/server/views';
import { matchTitle } from './league';
import { cx, TeamLogo } from './ui/basic';

async function Card({ m, final }: { m: MatchCard; final?: boolean }) {
  const { t, lang } = await getDict();
  const done = m.status === 'COMPLETED';
  const row = (team: MatchCard['teamA'], maps: number) => {
    const won = done && m.winnerId === team?.id;
    return (
      <div className={cx('flex items-center gap-2 px-2.5 py-1.5', done && !won && 'opacity-50')}>
        <TeamLogo team={team} size={22} />
        <span className={cx('min-w-0 flex-1 truncate text-[13px]', won && 'font-semibold')}>{team?.name ?? t.common.tbd}</span>
        <span className={cx('nums w-5 text-right text-sm', won ? 'text-gold' : 'text-mute')}>{done || m.status === 'LIVE' ? maps : ''}</span>
      </div>
    );
  };
  return (
    <Link href={`/matches/${m.id}`} className={cx('block w-full overflow-hidden rounded-[10px] border bg-ink/80 transition-colors hover:border-violet/60',
      final ? 'border-gold/50 shadow-[0_0_40px_-10px_rgb(242_196_109/0.5)]' : m.status === 'LIVE' ? 'border-live/50' : 'border-frost/10')}>
      <div className="flex items-center justify-between border-b border-frost/[0.06] px-2.5 py-1 text-[11px] text-mute">
        <span>{matchTitle({ ...m, stageType: 'PLAYOFF' }, t)}</span><span>BO{m.bo}{m.scheduledAt && !done ? ` · ${fmtDate(m.scheduledAt, lang, { day: 'numeric', month: 'short' })}` : ''}</span>
      </div>
      {row(m.teamA, m.mapsA)}
      <div className="h-px bg-frost/[0.06]" />
      {row(m.teamB, m.mapsB)}
    </Link>
  );
}

export async function Bracket({ matches }: { matches: MatchCard[] }) {
  const { t } = await getDict();
  const main = matches.filter((m) => !m.isThirdPlace);
  const third = matches.find((m) => m.isThirdPlace);
  const rounds = Math.max(...main.map((m) => m.round));
  const cols = Array.from({ length: rounds }, (_, i) => {
    const r = i + 1; const slots = 2 ** (rounds - r);
    return { r, slots: Array.from({ length: slots }, (_, s) => main.find((m) => m.round === r && m.slot === s) ?? null) };
  });
  const H = Math.max(2 ** (rounds - 1), 1) * 112;
  const champion = main.find((m) => m.isFinal && m.status === 'COMPLETED');
  return (
    <div className="overflow-x-auto scrollbar-thin pb-2">
      <div className="flex min-w-max items-stretch" style={{ height: H }}>
        {cols.map((c, ci) => (
          <div key={c.r} className="flex items-stretch">
            <div className="flex w-[220px] flex-col justify-around">
              {c.slots.map((m, si) => <div key={si} className="px-1">{m ? <Card m={m} final={m.isFinal} /> : <div className="h-[78px]" />}</div>)}
            </div>
            {ci < cols.length - 1 && (
              <svg className="h-full w-10 shrink-0 text-frost/25" viewBox="0 0 40 100" preserveAspectRatio="none" aria-hidden>
                {c.slots.map((m, si) => {
                  const n = c.slots.length; const y1 = ((si + 0.5) / n) * 100; const y2 = ((Math.floor(si / 2) + 0.5) / (n / 2)) * 100;
                  const lit = m?.status === 'COMPLETED';
                  return <path key={si} d={`M0 ${y1} H20 V${y2} H40`} fill="none" stroke="currentColor" strokeWidth={1.5} vectorEffect="non-scaling-stroke" className={cx(lit && 'text-violet/70')}
                    style={{ strokeDasharray: 200, strokeDashoffset: 0, animation: `draw 0.9s ease-out ${0.15 * ci}s both` }} />;
                })}
              </svg>
            )}
          </div>
        ))}
        {champion && (
          <div className="flex w-[180px] flex-col items-center justify-center gap-2 pl-6 text-center">
            <Trophy className="size-9 text-gold" />
            <span className="text-xs text-mute">{t.tournament.champion}</span>
            <span className="display text-lg font-semibold text-gold">{champion.winnerId === champion.teamA?.id ? champion.teamA?.name : champion.teamB?.name}</span>
          </div>
        )}
      </div>
      {third && <div className="mt-6 w-[220px] px-1"><p className="mb-2 text-xs text-mute">{t.tournament.third}</p><Card m={third} /></div>}
      <style>{'@keyframes draw { from { stroke-dashoffset: 200 } to { stroke-dashoffset: 0 } }'}</style>
    </div>
  );
}
