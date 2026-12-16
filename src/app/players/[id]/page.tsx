import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Award, ExternalLink, Lock } from 'lucide-react';
import { MatchRow } from '@/components/league';
import { Avatar, Badge, cx, EmptyState, Panel, Progress, SectionTitle, Stat, statusTone } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { computeMetrics } from '@/server/stats/derived';
import { achievementCatalogue, league, matchCard, playerExtras } from '@/server/views';

const rarityTone = { COMMON: 'neutral', RARE: 'frost', EPIC: 'violet', LEGENDARY: 'gold' } as const;

export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t, f, lang } = await getDict();
  const L = await league();
  const p = L?.playerById.get(id);
  if (!L || !p || !L.playerById.has(p.id)) notFound();
  const x = await playerExtras(id);
  const a = L.aggs.find((r) => r.playerId === id);
  const metrics = (await computeMetrics(L.data, L.aggs)).get(id);
  const mvps = L.data.matches.filter((m) => m.result && m.mvpPlayerId === id).length;
  const myMatches = L.data.matches.filter((m) => L.rows.some((r) => r.matchId === m.id && r.playerId === id)).slice(-6).reverse();
  const awards = L.awards.filter((aw) => aw.available && aw.ranking[0]?.playerId === id);
  const unlocked = new Set(x.unlocked.map((u) => u.key));
  const levelPct = ((x.xp - x.levelXp) / Math.max(1, x.nextLevelXp - x.levelXp)) * 100;
  const dash = (v: number | null | undefined, d = 0) => (v == null ? '—' : d ? v.toFixed(d) : String(v));

  return (
    <div className="space-y-6">
      <Panel frost className="flex flex-col gap-6 p-6 sm:flex-row sm:items-center">
        <Avatar src={p.avatarUrl} name={p.nickname} size={96} className="ring-2 ring-violet/40" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="display text-3xl font-bold">{p.nickname}</h1>
            {awards.map((aw) => <Badge key={aw.key} tone="gold"><Award className="size-3" />{t.awards[aw.key]}</Badge>)}
          </div>
          <p className="mt-1 text-mute">{p.fullName}{p.teamName && <> · <Link href={`/teams/${p.teamId}`} className="text-snow hover:text-violet">{p.teamName}</Link></>}{!p.teamName && p.freeAgent && <> · {t.players.freeAgent}</>}</p>
          <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
            <span className="flex items-center gap-2"><span className="text-mute">{f(t.me.level, { n: x.level })}</span><Progress value={levelPct} className="w-28" tone="frost" label="XP" /></span>
            {x.rank && <span className="text-mute">{t.players.rank} <span className="nums text-snow">#{x.rank}</span></span>}
            {x.steam && <a href={x.steam.profileUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-mute hover:text-snow">{t.players.steam}<ExternalLink className="size-3" /></a>}
            {x.steam && <Badge tone={statusTone(x.steam.status)}>Steam: {(t.status as Record<string, string>)[x.steam.status]}</Badge>}
          </div>
        </div>
      </Panel>

      <Panel className="grid grid-cols-3 gap-5 p-5 sm:grid-cols-6">
        <Stat label={t.stats.rating} value={dash(a?.rating, 2)} />
        <Stat label={t.stats.kd} value={dash(a?.kd, 2)} />
        <Stat label={t.stats.adr} value={dash(a?.adr)} />
        <Stat label={t.stats.hs} value={a ? `${a.hsPct}%` : '—'} />
        <Stat label={t.stats.mvps} value={mvps} />
        <Stat label={t.stats.clutches} value={dash(a?.clutchesWon)} />
        <Stat label={t.stats.mapsPlayed} value={dash(a?.maps)} />
        <Stat label={`${t.common.win}/${t.common.loss}`} value={a ? `${a.matchWins}–${a.matches - a.matchWins}` : '—'} />
        <Stat label={t.common.kills} value={dash(a?.kills)} />
        <Stat label={t.common.deaths} value={dash(a?.deaths)} />
        <Stat label={t.stats.fk} value={dash(a?.firstKills)} />
        <Stat label={t.stats.aces} value={dash(a?.aces)} />
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <Panel className="p-5 sm:p-6">
          <SectionTitle title={t.players.recent} />
          {myMatches.length ? <div className="space-y-2">{myMatches.map((m) => <MatchRow key={m.id} m={matchCard(L, m)} compact />)}</div> : <EmptyState title={t.stats.noData} />}
        </Panel>
        <Panel className="p-5" id="achievements">
          <SectionTitle title={t.players.achievements} sub={`${unlocked.size} / ${achievementCatalogue.length}`} />
          <ul className="grid gap-2">
            {achievementCatalogue.map((d) => {
              const has = unlocked.has(d.key);
              if (d.hidden && !has) return (
                <li key={d.key} className="tile flex items-center gap-3 px-3 py-2.5 text-mute"><Lock className="size-4" /><span className="text-sm">???</span><Badge className="ml-auto" tone="violet">{d.rarity.toLowerCase()}</Badge></li>
              );
              const v = metrics ? metrics[d.metric] : 0;
              return (
                <li key={d.key} className={cx('tile px-3 py-2.5', has && 'border-gold/30 bg-gold/[0.04]')}>
                  <div className="flex items-center gap-2">
                    <Award className={cx('size-4', has ? 'text-gold' : 'text-faint')} />
                    <span className="text-sm font-medium">{lang === 'uk' ? d.nameUk : d.nameEn}</span>
                    <Badge className="ml-auto" tone={rarityTone[d.rarity]}>{d.xp} XP</Badge>
                  </div>
                  <p className="mt-1 text-xs text-mute">{lang === 'uk' ? d.descUk : d.descEn}</p>
                  {!has && <Progress value={(Math.min(v, d.threshold) / d.threshold) * 100} className="mt-2 h-1" tone="violet" label={d.nameEn} />}
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
