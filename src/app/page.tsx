import Link from 'next/link';
import { Coins, Crown, Gift, Snowflake, Swords } from 'lucide-react';
import { ActivityFeed, MatchRow, PlayerChip, StandingsTable, StatusBadge } from '@/components/league';
import { Avatar, Badge, cx, EmptyState, LinkButton, Panel, SectionTitle, TeamLogo } from '@/components/ui/basic';
import { AnimatedNumber, Countdown } from '@/components/ui/interactive';
import { getDict } from '@/i18n/server';
import { fmtDate, fmtNum } from '@/lib/format';
import { homeView, matchCard } from '@/server/views';
import { getPrizePool } from '@/server/prizepool';
import { PrizePoolCard } from '@/components/prize-pool';

export default async function Home() {
  const { t, f, lang } = await getDict();
  const [v, pool] = await Promise.all([homeView(), getPrizePool()]);
  if (!v) return <Panel className="mt-10"><EmptyState icon={<Snowflake className="size-8" />} title={t.tournament.noStages} /></Panel>;
  const { L, counters, countdown, featured } = v;
  const status = L.tournament.status;
  const registrationOpen = status === 'REGISTRATION' && L.settings.registrationOpen;
  const nextLabel = countdown.next ? { firstMatch: t.home.firstMatch, playoffs: t.home.playoffs, final: t.home.final }[countdown.next.key] : null;
  const standings = L.standings && L.standings.rows.some((r) => r.played) ? L.standings : null;

  return (
    <div className="space-y-10">
      {/* Hero: title on the left, the round-clock countdown on the right. */}
      <section className="relative grid items-center gap-8 pt-6 lg:min-h-[58vh] lg:grid-cols-[1.15fr_1fr] lg:gap-12">
        <div>
          <div className="mb-5 flex flex-wrap items-center gap-2">
            {status === 'REGISTRATION' ? (
              registrationOpen
                ? <span className="inline-flex items-center gap-2 rounded-full border border-win/40 bg-win/10 px-3 py-1 text-xs font-semibold text-win"><span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-win opacity-60 motion-reduce:hidden" /><span className="relative inline-flex size-2 rounded-full bg-win" /></span>{t.home.regOpen}</span>
                : <span className="inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-semibold text-gold"><span className="size-2 rounded-full bg-gold" />{t.home.regSoon}</span>
            ) : <StatusBadge status={status} />}
            <Badge tone="frost"><Snowflake className="size-3" />{L.tournament.edition}</Badge>
          </div>
          <h1 className="display text-[44px] font-bold leading-[0.98] text-snow [text-shadow:0_0_40px_rgb(162_116_255/0.35)] sm:text-[64px] lg:text-[78px]">
            <span className="block text-snow">Appexoft</span>
            <span className="block">Christmas</span>
            <span className="block text-snow">CS2 League</span>
          </h1>
          <p className="mt-6 max-w-[54ch] text-[17px] leading-relaxed text-mute">{t.home.lead}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            {registrationOpen ? <LinkButton href="/register" size="lg">{t.home.register}</LinkButton>
              : status === 'REGISTRATION' && <LinkButton href="/rules" size="lg">{t.home.readRules}</LinkButton>}
            <LinkButton href="/tournament" size="lg" variant="ghost">{t.home.explore}</LinkButton>
          </div>
        </div>

        <Panel frost hud className="p-6 sm:p-8">
          <div className="mb-5 flex items-center justify-between gap-3">
            <p className="text-sm text-mute">
              {countdown.next ? <>{t.home.countdownTo} <span className="text-snow">{nextLabel}</span></> : status === 'COMPLETED' ? t.home.finished : status === 'ONGOING' ? t.home.started : t.home.noDate}
            </p>
            <Swords className="size-5 text-frost-dim" aria-hidden />
          </div>
          {countdown.next ? <Countdown to={countdown.next.at} /> : (
            <div className="nums display text-[44px] font-semibold leading-none text-frost sm:text-[64px]">{status === 'COMPLETED' ? 'GG' : 'LIVE'}</div>
          )}
          <dl className="mt-8 grid grid-cols-3 gap-3 border-t border-frost/[0.07] pt-5 text-sm">
            {countdown.all.map((c) => (
              <div key={c.key} className={cx(countdown.next?.key === c.key && 'text-frost')}>
                <dt className="text-xs text-mute">{{ firstMatch: t.tournament.start, playoffs: t.tournament.playoffStart, final: t.tournament.finalDate }[c.key]}</dt>
                <dd className="nums mt-1">{c.at ? fmtDate(c.at, lang, { day: 'numeric', month: 'short' }) : '—'}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </section>

      <PrizePoolCard pool={pool} lang={lang} />

      {/* Live numbers strip */}
      <Panel className="grid grid-cols-2 divide-frost/[0.07] sm:grid-cols-3 lg:grid-cols-6 lg:divide-x">
        {[
          { l: t.home.statPlayers, v: <AnimatedNumber value={counters.players} /> },
          { l: t.home.statTeams, v: <AnimatedNumber value={counters.teams} /> },
          { l: t.home.statMatches, v: <AnimatedNumber value={counters.matches} /> },
          { l: t.home.statKills, v: <AnimatedNumber value={counters.kills} /> },
          { l: t.home.statMvp, v: v.mvp?.player ? <Link href={`/players/${v.mvp.player.id}`} className="hover:text-gold">{v.mvp.player.nickname}</Link> : '—' },
          { l: t.home.statStatus, v: <span className="text-base">{(t.status as Record<string, string>)[status]}</span> },
        ].map((s, i) => (
          <div key={i} className="px-5 py-5">
            <div className="nums display truncate text-2xl font-semibold sm:text-[28px]">{s.v}</div>
            <div className="mt-1 text-xs text-mute">{s.l}</div>
          </div>
        ))}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel className="p-5 sm:p-6 lg:col-span-2">
          <SectionTitle title={t.home.featured} action={featured && <Link href={`/matches/${featured.id}`} className="text-sm text-violet hover:underline">{t.common.viewMatch}</Link>} />
          {featured ? (
            <div>
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 py-4">
                {[featured.teamA, null, featured.teamB].map((team, i) => i === 1 ? (
                  <div key="vs" className="text-center">
                    {featured.status === 'COMPLETED' || featured.status === 'LIVE'
                      ? <div className="nums display text-4xl font-semibold">{featured.mapsA}<span className="text-faint">:</span>{featured.mapsB}</div>
                      : <div className="nums text-sm text-mute">BO{featured.bo}</div>}
                    <div className="mt-2"><StatusBadge status={featured.status} /></div>
                  </div>
                ) : (
                  <Link key={i} href={team ? `/teams/${team.id}` : '#'} className={cx('flex flex-col items-center gap-3 text-center', i === 2 && 'order-last')}>
                    <TeamLogo team={team} size={72} />
                    <span className="display text-lg font-semibold">{team?.name ?? t.common.tbd}</span>
                  </Link>
                ))}
              </div>
              {featured.odds && (
                <div className="mt-2">
                  <div className="mb-1.5 flex justify-between text-xs text-mute"><span>{Math.round(featured.odds.probA * 100)}%</span><span>{t.matches.winProb}</span><span>{100 - Math.round(featured.odds.probA * 100)}%</span></div>
                  <div className="flex h-2 overflow-hidden rounded-full bg-white/5"><div className="bg-violet" style={{ width: `${featured.odds.probA * 100}%` }} /><div className="flex-1 bg-frost/70" /></div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-mute">
                    <span>{fmtDate(featured.scheduledAt, lang, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</span>
                    {featured.odds.open && L.settings.features.predictions && <LinkButton href="/coins" size="sm" variant="gold"><Coins className="size-4" />{featured.odds.a.toFixed(2)} / {featured.odds.b.toFixed(2)}</LinkButton>}
                  </div>
                </div>
              )}
            </div>
          ) : <EmptyState icon={<Swords className="size-7" />} title={t.home.featured}>{t.home.featuredEmpty}</EmptyState>}
        </Panel>

        <Panel className="relative overflow-hidden p-5 sm:p-6">
          <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-gold/10 blur-3xl" aria-hidden />
          <SectionTitle title={t.home.mvp} />
          {v.mvp?.player ? (
            <div className="relative">
              <div className="flex items-center gap-4">
                <div className="relative">
                  <Avatar src={v.mvp.player.avatarUrl} name={v.mvp.player.nickname} size={72} className="ring-2 ring-gold/60" />
                  <Crown className="absolute -top-3 left-1/2 size-6 -translate-x-1/2 text-gold" aria-hidden />
                </div>
                <div className="min-w-0">
                  <Link href={`/players/${v.mvp.player.id}`} className="display block truncate text-2xl font-semibold hover:text-gold">{v.mvp.player.nickname}</Link>
                  <span className="text-sm text-mute">{v.mvp.player.teamName}</span>
                </div>
              </div>
              <dl className="mt-6 grid grid-cols-3 gap-3">
                {[[t.stats.rating, v.mvp.agg.rating.toFixed(2)], [t.stats.kd, v.mvp.agg.kd.toFixed(2)], [t.stats.adr, v.mvp.agg.adr]].map(([l, x]) => (
                  <div key={String(l)} className="tile px-3 py-2.5"><dd className="nums display text-xl font-semibold text-gold">{x}</dd><dt className="text-xs text-mute">{l}</dt></div>
                ))}
              </dl>
              {v.playerOfDay?.player && (
                <p className="mt-5 text-sm text-mute">{t.home.playerOfDay}: <Link href={`/players/${v.playerOfDay.player.id}`} className="text-snow hover:text-violet">{v.playerOfDay.player.nickname}</Link> <span className="nums">({v.playerOfDay.agg.rating.toFixed(2)})</span></p>
              )}
            </div>
          ) : <EmptyState icon={<Crown className="size-7" />} title={t.home.mvpEmpty} />}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel className="p-5 sm:p-6 lg:col-span-2">
          <SectionTitle title={t.home.standings} action={<Link href="/tournament" className="text-sm text-violet hover:underline">{t.common.seeAll}</Link>} />
          {standings ? <StandingsTable rows={standings.rows} teams={L.teamById} type={standings.type} limit={8} />
            : L.power.length ? (
              <ol className="grid gap-2 sm:grid-cols-2">
                {L.teams.filter((x) => x.status === 'APPROVED').map((team) => (
                  <li key={team.id}><Link href={`/teams/${team.id}`} className="tile flex items-center gap-3 px-3 py-2.5 hover:border-frost/20"><TeamLogo team={team} size={30} /><span className="font-medium">{team.name}</span>{team.seed && <span className="nums ml-auto text-xs text-mute">#{team.seed}</span>}</Link></li>
                ))}
              </ol>
            ) : <EmptyState title={t.teams.empty} action={registrationOpen && <LinkButton href="/register" variant="ghost" size="sm">{t.home.register}</LinkButton>} />}
          {L.data.matches.some((m) => m.status === 'UPCOMING' || m.status === 'LIVE') && (
            <div className="mt-6 space-y-2">
              {L.data.matches.filter((m) => m.status === 'LIVE' || m.status === 'UPCOMING').slice(0, 3).map((m) => <MatchRow key={m.id} m={matchCard(L, m)} compact />)}
            </div>
          )}
        </Panel>
        <Panel className="p-5 sm:p-6">
          <SectionTitle title={t.home.activity} />
          <ActivityFeed items={v.activity} />
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel className="p-5 sm:p-6">
          <SectionTitle title={t.home.leaders} action={<Link href="/leaderboard" className="text-sm text-violet hover:underline">{t.common.seeAll}</Link>} />
          {v.leaders.length ? (
            <ol className="space-y-1.5">
              {v.leaders.map((x, i) => x.player && (
                <li key={x.agg.playerId} className="flex items-center gap-3 rounded-lg px-1 py-1.5">
                  <span className={cx('nums w-5 text-center text-sm', i === 0 ? 'text-gold' : i < 3 ? 'text-frost' : 'text-faint')}>{i + 1}</span>
                  <PlayerChip p={x.player} size={30} />
                  <span className="nums ml-auto font-semibold">{x.agg.rating.toFixed(2)}</span>
                </li>
              ))}
            </ol>
          ) : <EmptyState title={t.leaderboard.empty} />}
        </Panel>

        {L.settings.features.predictions && (
          <Panel className="p-5 sm:p-6">
            <SectionTitle title={t.home.economy} action={<Link href="/coins" className="text-sm text-violet hover:underline">{t.common.open}</Link>} />
            <p className="text-sm leading-relaxed text-mute">{f(t.home.economyLead, {})}</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="tile px-3 py-3"><div className="nums text-xl font-semibold text-gold"><AnimatedNumber value={v.circulation} /></div><div className="text-xs text-mute">APC {t.home.inCirculation}</div></div>
              <div className="tile px-3 py-3"><div className="nums text-xl font-semibold"><AnimatedNumber value={v.openPredictions} /></div><div className="text-xs text-mute">{t.home.openPredictions}</div></div>
            </div>
          </Panel>
        )}

        {!L.settings.features.rewards && (
          <Panel frost className="p-5 sm:p-6">
            <SectionTitle title={t.nav.rewards} action={<Link href="/rewards" className="text-sm text-violet hover:underline">{t.common.seeAll}</Link>} />
            <div className="tile flex items-center gap-3 p-3"><Gift className="size-6 flex-none text-gold" /><p className="text-sm text-mute">{t.rewards.soonLead}</p></div>
          </Panel>
        )}
        {L.settings.features.rewards && (
          <Panel frost className="p-5 sm:p-6">
            <SectionTitle title={t.home.christmas} action={<Link href="/rewards" className="text-sm text-violet hover:underline">{t.common.seeAll}</Link>} sub={t.home.christmasLead} />
            <ul className="space-y-2">
              {v.christmas.map((r) => (
                <li key={r.id}><Link href="/rewards" className="tile flex items-center gap-3 p-2 hover:border-frost/20">
                  {r.imageUrl ? <img src={r.imageUrl} alt="" className="size-12 rounded-md object-cover" /> : <Gift className="size-6" />}
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{lang === 'uk' ? r.nameUk : r.nameEn}</span>
                  <span className="nums pr-2 text-sm text-gold">{fmtNum(r.price, lang)}</span>
                </Link></li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </div>
  );
}
