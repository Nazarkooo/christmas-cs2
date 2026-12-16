import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Crown, ExternalLink } from 'lucide-react';
import { matchTitle, StatusBadge } from '@/components/league';
import { MatchMaps, type MapView, type ScoreRow } from '@/components/match-maps';
import { Markets } from '@/components/predict';
import { LiveBoard } from '@/components/live-board';
import { liveView } from '@/server/live-core';
import { Avatar, Badge, buttonClass, cx, Panel, SectionTitle, TeamLogo } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { fmtDate, fmtNum } from '@/lib/format';
import { getCurrentUser } from '@/server/auth/current';
import { matchMarketDefs, myPredictions } from '@/server/markets-view';
import { db, schema } from '@/db';
import { eq, sql } from 'drizzle-orm';
import { aggregatePlayers } from '@/server/stats/calc';
import { league, matchCard } from '@/server/views';

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t, lang } = await getDict();
  const L = await league();
  const m = L?.data.matches.find((x) => x.id === id);
  if (!L || !m) notFound();
  const card = matchCard(L, m);
  const user = await getCurrentUser();
  const mine = await myPredictions(user?.id, L.tournament.id);
  const defs = matchMarketDefs(L, m, t, mine);
  const [predStats] = await db.select({ n: sql<number>`count(*)::int`, staked: sql<number>`coalesce(sum(stake),0)::int` }).from(schema.predictions).where(eq(schema.predictions.matchId, m.id));
  const stats = L.data.stats.filter((s) => s.matchId === m.id);
  const toRow = (s: (typeof stats)[number]): ScoreRow => {
    const p = s.playerId ? L.playerById.get(s.playerId) : null;
    return { playerId: s.playerId, nick: p?.nickname ?? s.sourceNick, avatarUrl: p?.avatarUrl ?? null, sub: s.isSubstitute, k: s.kills, d: s.deaths, a: s.assists, adr: s.adr, hs: s.hsPct, fk: s.firstKills, cl: s.clutchesWon, rating: s.rating };
  };
  const maps: MapView[] = m.maps.map((mp) => {
    const ms = stats.filter((s) => s.mapId === mp.id);
    const halves = mp.rounds.length ? { A: [0, 0, 0], B: [0, 0, 0] } : null;
    for (const r of mp.rounds) halves![r.winner][r.n <= 12 ? 0 : r.n <= 24 ? 1 : 2]++;
    return { order: mp.order, name: mp.mapName, scoreA: mp.scoreA, scoreB: mp.scoreB, source: mp.source, fastcupUrl: mp.fastcupUrl, rowsA: ms.filter((s) => s.side === 'A').map(toRow), rowsB: ms.filter((s) => s.side === 'B').map(toRow), halves, rounds: mp.rounds };
  });
  // Series totals per player.
  const seriesRows = (side: 'A' | 'B') => {
    const list = stats.filter((s) => s.side === side);
    const keys = [...new Set(list.map((s) => s.playerId ?? `nick:${s.sourceNick}`))];
    return keys.map((k) => {
      const mine = list.filter((s) => (s.playerId ?? `nick:${s.sourceNick}`) === k);
      const rounds = mine.reduce((x, s) => x + s.rounds, 0);
      const sum = (f: (s: (typeof mine)[number]) => number) => mine.reduce((x, s) => x + f(s), 0);
      const base = toRow(mine[0]);
      return { ...base, k: sum((s) => s.kills), d: sum((s) => s.deaths), a: sum((s) => s.assists), adr: rounds ? sum((s) => s.adr * s.rounds) / rounds : 0,
        hs: sum((s) => s.kills) ? sum((s) => (s.hsPct * s.kills) / 100) / sum((s) => s.kills) * 100 : 0,
        fk: mine.every((s) => s.firstKills == null) ? null : sum((s) => s.firstKills ?? 0), cl: mine.every((s) => s.clutchesWon == null) ? null : sum((s) => s.clutchesWon ?? 0),
        rating: rounds ? sum((s) => s.rating * s.rounds) / rounds : 0 };
    });
  };
  const comp = (teamId: string | null) => {
    const ids = L.players.filter((p) => p.teamId === teamId).map((p) => p.id);
    const a = aggregatePlayers(L.rows.filter((r) => ids.includes(r.playerId)));
    const rounds = a.reduce((s, x) => s + x.rounds, 0);
    return { rating: rounds ? a.reduce((s, x) => s + x.rating * x.rounds, 0) / rounds : null, adr: rounds ? a.reduce((s, x) => s + x.adr * x.rounds, 0) / rounds : null, kd: a.length ? a.reduce((s, x) => s + x.kd, 0) / a.length : null };
  };
  const cA = comp(m.teamAId), cB = comp(m.teamBId);
  const fA = m.teamAId ? L.forms.get(m.teamAId) : null, fB = m.teamBId ? L.forms.get(m.teamBId) : null;
  const title = matchTitle({ ...m, stageType: m.stage?.type }, t);
  const done = m.status === 'COMPLETED' || m.status === 'LIVE';
  const lv = m.status === 'LIVE' ? liveView(m, L.settings) : null;
  const liveStamp = lv ? [m.status, m.mapsA, m.mapsB, lv.mapIndex, lv.a, lv.b, lv.reason, lv.mapOpen, lv.matchOpen].join('|') : '';

  return (
    <div className="space-y-6">
      <Panel frost hud className={cx('p-6 sm:p-8', m.isFinal && 'border-gold/30')}>
        <div className="mb-6 flex flex-wrap items-center justify-center gap-2 text-sm text-mute">
          <span>{title}</span><Badge>BO{m.bo}</Badge><StatusBadge status={m.status} /><span>{fmtDate(m.completedAt ?? m.scheduledAt, lang, { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</span>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          {[card.teamA, card.teamB].map((team, i) => (
            <Link key={i} href={team ? `/teams/${team.id}` : '#'} className={cx('flex flex-col items-center gap-3 text-center', i === 1 && 'order-last')}>
              <TeamLogo team={team} size={84} />
              <span className={cx('display text-xl font-semibold sm:text-2xl', m.winnerId && m.winnerId !== team?.id && 'text-mute')}>{team?.name ?? t.common.tbd}</span>
            </Link>
          ))}
          <div className="text-center">
            {done ? <div className="nums display text-5xl font-bold sm:text-6xl">{m.mapsA}<span className="mx-1 text-faint">:</span>{m.mapsB}</div> : <div className="nums text-2xl text-mute">{t.common.vs}</div>}
            {m.isForfeit && <p className="mt-1 text-xs text-gold">{t.matches.forfeit}</p>}
          </div>
        </div>
        {m.maps.length > 0 && <div className="mt-6 flex flex-wrap justify-center gap-2">{m.maps.map((mp) => <Badge key={mp.id} tone="frost">{mp.mapName} <span className="nums">{mp.scoreA}:{mp.scoreB}</span></Badge>)}</div>}
        {lv && <LiveBoard matchId={m.id} initial={lv} stamp={liveStamp} fetchedAt={m.live?.fetchedAt ?? null} bo={m.bo} tagA={card.teamA?.tag ?? card.teamA?.name ?? 'A'} tagB={card.teamB?.tag ?? card.teamB?.name ?? 'B'} pollMs={L.settings.liveBetting.pollSeconds * 1000} />}
        {m.lobbyUrl && m.status !== 'COMPLETED' && user && <div className="mt-6 text-center"><a href={m.lobbyUrl} target="_blank" rel="noreferrer" className={buttonClass('ghost', 'sm')}>{t.matches.lobby}<ExternalLink className="size-3.5" /></a></div>}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Panel className="p-5 sm:p-6">
          <SectionTitle title={t.matches.scoreboard} />
          <MatchMaps maps={maps} series={{ rowsA: seriesRows('A'), rowsB: seriesRows('B') }} teamA={card.teamA} teamB={card.teamB} />
        </Panel>
        <div className="space-y-6">
          {card.mvp && (
            <Panel className="p-5">
              <SectionTitle title={t.matches.mvp} />
              <Link href={`/players/${card.mvp.id}`} className="flex items-center gap-3">
                <div className="relative"><Avatar src={card.mvp.avatarUrl} name={card.mvp.nickname} size={56} className="ring-2 ring-gold/60" /><Crown className="absolute -top-2.5 left-1/2 size-5 -translate-x-1/2 text-gold" /></div>
                <div><p className="display text-lg font-semibold hover:text-gold">{card.mvp.nickname}</p><p className="text-sm text-mute">{card.mvp.teamName}</p></div>
              </Link>
            </Panel>
          )}
          {L.settings.features.predictions && defs.length > 0 && (
            <Panel className="p-5">
              <SectionTitle title={t.matches.predictions} sub={`${predStats.n} ${t.matches.totalPredictions} · ${fmtNum(predStats.staked, lang)} APC ${t.matches.staked}`} />
              <Markets markets={defs} balance={user?.balance ?? null} limits={{ min: L.settings.minStake, max: L.settings.maxStake }} compact />
              {!user && <p className="mt-3 text-xs text-mute">{t.coins.loginToPlay}</p>}
            </Panel>
          )}
          <Panel className="p-5">
            <SectionTitle title={t.matches.comparison} />
            <dl className="space-y-3 text-sm">
              {[
                [t.stats.winRate, fA ? `${fA.wins}/${fA.played}` : '—', fB ? `${fB.wins}/${fB.played}` : '—'],
                [t.stats.rating, cA.rating?.toFixed(2) ?? '—', cB.rating?.toFixed(2) ?? '—'],
                [t.stats.kd, cA.kd?.toFixed(2) ?? '—', cB.kd?.toFixed(2) ?? '—'],
                [t.stats.adr, cA.adr ? Math.round(cA.adr) : '—', cB.adr ? Math.round(cB.adr) : '—'],
                [t.leaderboard.recent, fA?.recent.slice(-3).map((w) => (w ? 'W' : 'L')).join(' ') || '—', fB?.recent.slice(-3).map((w) => (w ? 'W' : 'L')).join(' ') || '—'],
              ].map(([k, a, b]) => <div key={String(k)} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3"><span className="nums">{a}</span><dt className="text-center text-xs text-mute">{k}</dt><span className="nums text-right">{b}</span></div>)}
            </dl>
            {card.odds && <div className="mt-4"><div className="mb-1 flex justify-between text-xs text-mute"><span>{Math.round(card.odds.probA * 100)}%</span><span>{t.matches.winProb}</span><span>{100 - Math.round(card.odds.probA * 100)}%</span></div><div className="flex h-1.5 overflow-hidden rounded-full"><div className="bg-violet" style={{ width: `${card.odds.probA * 100}%` }} /><div className="flex-1 bg-frost/70" /></div></div>}
          </Panel>
        </div>
      </div>
    </div>
  );
}
