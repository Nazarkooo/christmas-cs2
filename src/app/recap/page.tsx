import Link from 'next/link';
import type { Metadata } from 'next';
import { Award, Crown, Flame, Trophy } from 'lucide-react';
import { MatchRow } from '@/components/league';
import { Avatar, Badge, PageHeader, Panel, SectionTitle, TeamLogo } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { league, records, votesSummary } from '@/server/views';

export const metadata: Metadata = { title: 'Tournament recap' };

export default async function RecapPage() {
  const { t } = await getDict();
  const L = await league();
  if (!L) return null;
  const done = L.tournament.status === 'COMPLETED';
  const rec = records(L);
  const votes = await votesSummary(L.tournament.id);
  const champion = L.tournament.championTeamId ? L.teamById.get(L.tournament.championTeamId) : null;
  const runner = L.tournament.runnerUpTeamId ? L.teamById.get(L.tournament.runnerUpTeamId) : null;
  const pick = ['mvp', 'awper', 'rifler', 'pistol', 'clutcher', 'deaths'] as const;
  return (
    <div className="space-y-6">
      <PageHeader title={`${t.recap.title}: ${L.tournament.name}`} lead={done ? undefined : t.recap.notReady} />
      <div className="grid gap-4 sm:grid-cols-2">
        {[[t.recap.champion, champion, 'text-gold'], [t.recap.runnerUp, runner, 'text-frost']].map(([label, team, c], i) => (
          <Panel key={i} frost={i === 0} className="flex items-center gap-4 p-6">
            <Trophy className={`size-10 ${c}`} />
            {team ? <><TeamLogo team={team as never} size={56} /><div><p className="text-sm text-mute">{label as string}</p><p className="display text-2xl font-bold">{(team as { name: string }).name}</p></div></> : <div><p className="text-sm text-mute">{label as string}</p><p className="text-xl text-faint">TBD</p></div>}
          </Panel>
        ))}
      </div>
      <Panel className="p-5 sm:p-6">
        <SectionTitle title={t.stats.awards} />
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {pick.map((k) => {
            const aw = L.awards.find((a) => a.key === k)!;
            const p = aw.available ? L.playerById.get(aw.ranking[0].playerId) : null;
            return (
              <li key={k} className="tile flex items-center gap-3 p-3">
                {k === 'mvp' ? <Crown className="size-5 text-gold" /> : <Award className="size-5 text-gold" />}
                <div className="min-w-0 flex-1"><p className="text-xs text-mute">{k === 'mvp' ? t.recap.bestPlayer : t.awards[k]}</p>
                  {p ? <Link href={`/players/${p.id}`} className="flex items-center gap-2 font-medium hover:text-violet"><Avatar src={p.avatarUrl} name={p.nickname} size={22} />{p.nickname}</Link> : <p className="text-sm text-faint">{(t.awards.reasons as Record<string, string>)[aw.unavailableReason ?? 'no_data']}</p>}
                </div>
                {p && <span className="nums text-sm text-gold">{aw.ranking[0].value}</span>}
              </li>
            );
          })}
        </ul>
      </Panel>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel className="p-5 sm:p-6">
          <SectionTitle title={<span className="flex items-center gap-2"><Flame className="size-5 text-live" />{t.recap.mostExciting}</span>} />
          {rec.mostExciting ? <MatchRow m={rec.mostExciting} /> : <p className="text-sm text-mute">{t.stats.noData}</p>}
        </Panel>
        <Panel className="p-5 sm:p-6">
          <SectionTitle title={t.recap.records} />
          <dl className="space-y-3 text-sm">
            {rec.mostKills?.player && <div className="flex justify-between gap-3"><dt className="text-mute">{t.recap.mostKillsMap}</dt><dd><Link href={`/matches/${rec.mostKills.matchId}`} className="hover:text-violet">{rec.mostKills.player.nickname} <span className="nums text-gold">{rec.mostKills.value}</span></Link></dd></div>}
            {rec.bestRating?.player && <div className="flex justify-between gap-3"><dt className="text-mute">{t.recap.highestRating}</dt><dd><Link href={`/matches/${rec.bestRating.matchId}`} className="hover:text-violet">{rec.bestRating.player.nickname} <span className="nums text-gold">{rec.bestRating.value.toFixed(2)}</span></Link></dd></div>}
            {rec.longestMap && <div className="flex justify-between gap-3"><dt className="text-mute">{t.recap.longestMap}</dt><dd><Link href={`/matches/${rec.longestMap.match.id}`} className="hover:text-violet">{rec.longestMap.map} <span className="nums">{rec.longestMap.score}</span></Link></dd></div>}
            {rec.biggestWin && <div className="flex justify-between gap-3"><dt className="text-mute">{t.recap.biggestWin}</dt><dd><Link href={`/matches/${rec.biggestWin.match.id}`} className="hover:text-violet">{rec.biggestWin.map} <span className="nums">{rec.biggestWin.score}</span></Link></dd></div>}
            {!rec.mostKills && <p className="text-mute">{t.stats.noData}</p>}
          </dl>
          {votes.counts.length > 0 && (
            <>
              <h3 className="mb-2 mt-6 text-sm font-medium text-mute">{t.recap.votes}</h3>
              <ol className="space-y-1.5 text-sm">{votes.counts.slice(0, 5).map((v, i) => <li key={v.playerId} className="flex items-center gap-2"><span className="nums w-4 text-faint">{i + 1}</span>{L.playerById.get(v.playerId)?.nickname}<Badge className="ml-auto">{v.n}</Badge></li>)}</ol>
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}
