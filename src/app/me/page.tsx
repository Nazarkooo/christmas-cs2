import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Award, ExternalLink } from 'lucide-react';
import { MatchRow } from '@/components/league';
import { AvatarUpload, ChangePassword, InviteResponse, VoteBox } from '@/components/player-actions';
import { Badge, cx, Panel, Progress, SectionTitle, Stat, statusTone } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { fmtDate, fmtNum } from '@/lib/format';
import { getCurrentUser } from '@/server/auth/current';
import { pendingInvitesFor } from '@/server/registration';
import { achievementCatalogue, league, matchCard, playerExtras, userEconomy, votesSummary } from '@/server/views';

export const metadata = { title: 'My profile' };

export default async function MePage() {
  const { t, f, lang } = await getDict();
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/me');
  const L = await league();
  const eco = await userEconomy(user.id);
  const pid = user.player?.id;
  const x = pid ? await playerExtras(pid) : null;
  const a = pid && L ? L.aggs.find((r) => r.playerId === pid) : undefined;
  const p = pid && L ? L.playerById.get(pid) : undefined;
  const invites = pid ? await pendingInvitesFor(pid) : [];
  const votes = L && L.settings.features.voting ? await votesSummary(L.tournament.id, user.id) : null;
  const mvps = pid && L ? L.data.matches.filter((m) => m.result && m.mvpPlayerId === pid).length : 0;
  const recent = pid && L ? L.data.matches.filter((m) => L.rows.some((r) => r.matchId === m.id && r.playerId === pid)).slice(-4).reverse() : [];
  const unlocked = x ? achievementCatalogue.filter((d) => x.unlocked.some((u) => u.key === d.key)) : [];
  const levelPct = x ? ((x.xp - x.levelXp) / Math.max(1, x.nextLevelXp - x.levelXp)) * 100 : 0;

  return (
    <div className="space-y-6">
      {user.mustChangePassword && <Panel className="border-gold/40 p-5"><SectionTitle title={t.me.changePassword} sub={t.me.mustChange} /><ChangePassword forced /></Panel>}

      <Panel frost className="flex flex-col gap-6 p-6 sm:flex-row sm:items-center">
        {p ? <AvatarUpload current={p.avatarUrl} name={p.nickname} /> : null}
        <div className="min-w-0 flex-1">
          <h1 className="display text-3xl font-bold">{p?.nickname ?? user.username}</h1>
          <p className="mt-1 text-mute">{p?.fullName}{p?.teamName && <> · <Link href={`/teams/${p.teamId}`} className="text-snow hover:text-violet">{p.teamName}</Link></>}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <Badge tone={statusTone(user.status)}>{(t.status as Record<string, string>)[user.status]}</Badge>
            {user.roles.filter((r) => r !== 'PLAYER').map((r) => <Badge key={r} tone="violet">{r.replace('_', ' ').toLowerCase()}</Badge>)}
            {x?.steam && <a href={x.steam.profileUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-mute hover:text-snow">Steam<ExternalLink className="size-3" /></a>}
            {x?.rank && <span className="text-mute">{t.players.rank} <span className="nums text-snow">#{x.rank}</span></span>}
          </div>
        </div>
        {x && (
          <div className="w-full sm:w-56">
            <div className="flex items-baseline justify-between"><span className="display text-lg font-semibold">{f(t.me.level, { n: x.level })}</span><span className="nums text-xs text-mute">{x.xp} XP</span></div>
            <Progress value={levelPct} tone="frost" className="mt-2" label="XP" />
            <p className="mt-1.5 text-xs text-faint">{f(t.me.xpTo, { xp: Math.max(0, x.nextLevelXp - x.xp), n: x.level + 1 })}</p>
          </div>
        )}
      </Panel>

      {!pid && <Panel className="p-5 text-sm text-mute">{t.me.noPlayer}</Panel>}

      {invites.length > 0 && (
        <Panel className="border-violet/40 p-5"><SectionTitle title={t.me.invites} /><div className="space-y-2">{invites.map((i) => <InviteResponse key={i.invite.id} inviteId={i.invite.id} teamName={i.team.name} />)}</div></Panel>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {pid && (
          <Panel className="p-5 sm:p-6">
            <SectionTitle title={t.me.performance} />
            <div className="grid grid-cols-3 gap-5 sm:grid-cols-4">
              {[[t.stats.mapsPlayed, a?.maps], [`${t.common.win}/${t.common.loss}`, a ? `${a.matchWins}–${a.matches - a.matchWins}` : null], [t.common.kills, a?.kills], [t.common.deaths, a?.deaths],
                [t.stats.kd, a?.kd.toFixed(2)], [t.stats.adr, a?.adr], [t.stats.hs, a ? `${a.hsPct}%` : null], [t.stats.rating, a?.rating.toFixed(2)],
                [t.stats.mvps, mvps], [t.stats.clutches, a?.clutchesWon], [t.stats.aces, a?.aces], [t.stats.fk, a?.firstKills]].map(([l, v]) => <Stat key={String(l)} label={l} value={v ?? '—'} />)}
            </div>
          </Panel>
        )}
        <Panel className="p-5 sm:p-6">
          <SectionTitle title={t.me.economy} action={<Link href="/coins" className="text-sm text-violet hover:underline">{t.common.open}</Link>} />
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
            <Stat label={t.coins.balance} value={<span className="text-gold">{fmtNum(eco.wallet?.balance ?? 0, lang)}</span>} />
            <Stat label={t.coins.earned} value={fmtNum(eco.wallet?.totalEarned ?? 0, lang)} />
            <Stat label={t.coins.spent} value={fmtNum(eco.wallet?.totalSpent ?? 0, lang)} />
            <Stat label={t.coins.accuracy} value={eco.accuracy == null ? '—' : `${eco.accuracy}%`} sub={`${eco.correct} ${t.coins.correct}`} />
          </div>
          <h3 className="mb-2 mt-6 text-sm font-medium text-mute">{t.me.recentTx}</h3>
          <ul className="divide-y divide-frost/[0.06] text-sm">
            {eco.txs.slice(0, 5).map((tx) => <li key={tx.id} className="flex justify-between gap-3 py-1.5"><span className="truncate">{(t.coins.categories as Record<string, string>)[tx.category]}</span><span className={cx('nums', tx.amount > 0 ? 'text-win' : 'text-loss')}>{tx.amount > 0 ? '+' : ''}{tx.amount}</span></li>)}
            {!eco.txs.length && <li className="py-2 text-mute">{t.coins.noTx}</li>}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel className="p-5 lg:col-span-2">
          <SectionTitle title={t.players.recent} />
          {recent.length && L ? <div className="space-y-2">{recent.map((m) => <MatchRow key={m.id} m={matchCard(L, m)} compact />)}</div> : <p className="text-sm text-mute">{t.stats.noData}</p>}
          <h3 className="mb-2 mt-6 text-sm font-medium text-mute">{t.me.rewardHistory}</h3>
          <ul className="space-y-1.5 text-sm">
            {eco.redemptions.slice(0, 5).map(({ r, reward }) => <li key={r.id} className="flex items-center gap-3"><span>{lang === 'uk' ? reward.nameUk : reward.nameEn}</span><span className="text-xs text-faint">{fmtDate(r.createdAt, lang)}</span><Badge className="ml-auto" tone={statusTone(r.status)}>{(t.status as Record<string, string>)[r.status]}</Badge></li>)}
            {!eco.redemptions.length && <li className="text-mute">{t.rewards.none}</li>}
          </ul>
        </Panel>
        <Panel className="p-5">
          <SectionTitle title={t.me.recentAch} sub={`${unlocked.length} / ${achievementCatalogue.length}`} action={pid && <Link href={`/players/${pid}#achievements`} className="text-sm text-violet hover:underline">{t.common.seeAll}</Link>} />
          <ul className="flex flex-wrap gap-2">
            {unlocked.map((d) => <li key={d.key}><Badge tone="gold"><Award className="size-3" />{lang === 'uk' ? d.nameUk : d.nameEn}</Badge></li>)}
            {!unlocked.length && <li className="text-sm text-mute">—</li>}
          </ul>
        </Panel>
      </div>

      {votes && L && (
        <Panel className="p-5 sm:p-6">
          <SectionTitle title={t.me.vote} sub={t.me.voteLead} />
          <VoteBox players={L.players.filter((x) => x.id !== pid && x.teamId).map((x) => ({ id: x.id, nickname: x.nickname, avatarUrl: x.avatarUrl, teamName: x.teamName }))} mine={votes.mine} />
        </Panel>
      )}

      {!user.mustChangePassword && <Panel className="p-5 sm:p-6"><SectionTitle title={t.me.changePassword} /><ChangePassword /></Panel>}
    </div>
  );
}
