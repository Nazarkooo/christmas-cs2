import Link from 'next/link';
import type { Metadata } from 'next';
import { Coins, PauseCircle, Trophy } from 'lucide-react';
import { Markets, type MarketDef } from '@/components/predict';
import { Badge, cx, EmptyState, LinkButton, PageHeader, Panel, SectionTitle, Stat, statusTone, TeamLogo } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { fmtDate, fmtNum } from '@/lib/format';
import { getCurrentUser } from '@/server/auth/current';
import { matchMarketDefs, myPredictions } from '@/server/markets-view';
import { myExpressBets } from '@/server/express';
import { league, openMarkets, userEconomy } from '@/server/views';

export const metadata: Metadata = { title: 'AppexCoins' };

export default async function CoinsPage() {
  const { t, lang } = await getDict();
  const L = await league();
  if (!L) return null;
  const user = await getCurrentUser();
  const eco = user ? await userEconomy(user.id) : null;
  const mine = await myPredictions(user?.id, L.tournament.id);
  const xbets = user ? await myExpressBets(user.id) : [];
  const open = await openMarkets(L);
  const limits = { min: L.settings.minStake, max: L.settings.maxStake };
  const champ = open.champion;
  const myChamp = mine.find((p) => p.market === 'CHAMPION');
  const champDef: MarketDef = { key: 'champion', title: t.predict.champion, market: 'CHAMPION', matchId: null, open: champ.open, mine: myChamp ? { selection: myChamp.selection, stake: myChamp.stake, odds: myChamp.odds, status: myChamp.status } : null,
    options: champ.options.map((o) => ({ ...o, label: L.teamById.get(o.selection)?.name ?? '?' })) };
  const matchName = (id: string | null) => {
    const m = L.data.matches.find((x) => x.id === id);
    return m ? `${L.teamById.get(m.teamAId ?? '')?.name ?? 'TBD'} vs ${L.teamById.get(m.teamBId ?? '')?.name ?? 'TBD'}` : t.predict.champion;
  };
  const selectionName = (p: (typeof mine)[number]) => (p.market === 'EXACT_SCORE' ? p.selection : L.teamById.get(p.selection)?.name ?? p.selection);

  return (
    <div className="space-y-6">
      <PageHeader title={t.coins.title} lead={t.coins.lead} />
      {eco?.wallet ? (
        <Panel frost className="grid grid-cols-2 gap-6 p-6 sm:grid-cols-4">
          <Stat label={t.coins.balance} value={<span className="text-gold">{fmtNum(eco.wallet.balance, lang)}</span>} />
          <Stat label={t.coins.earned} value={fmtNum(eco.wallet.totalEarned, lang)} />
          <Stat label={t.coins.spent} value={fmtNum(eco.wallet.totalSpent, lang)} />
          <Stat label={t.coins.accuracy} value={eco.accuracy == null ? '—' : `${eco.accuracy}%`} sub={`${eco.correct} ${t.coins.correct}`} />
        </Panel>
      ) : (
        <Panel className="flex flex-wrap items-center justify-between gap-4 p-5"><p className="text-mute">{t.coins.loginToPlay}</p>{!user && <LinkButton href="/login?next=/coins">{t.nav.login}</LinkButton>}</Panel>
      )}

      {L.settings.predictionsPaused && <Panel className="flex items-center gap-3 border-gold/30 p-4 text-gold"><PauseCircle className="size-5" />{t.coins.paused}</Panel>}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Panel className="p-5 sm:p-6">
            <SectionTitle title={t.coins.markets} />
            {open.matches.length ? (
              <div className="space-y-6">
                {open.matches.map(({ card }) => {
                  const m = L.data.matches.find((x) => x.id === card.id)!;
                  return (
                    <div key={card.id}>
                      <Link href={`/matches/${card.id}`} className="mb-3 flex flex-wrap items-center gap-3 hover:text-violet">
                        <TeamLogo team={card.teamA} size={26} /><span className="font-medium">{card.teamA?.name}</span><span className="text-faint">{t.common.vs}</span>
                        <span className="font-medium">{card.teamB?.name}</span><TeamLogo team={card.teamB} size={26} />
                        <span className="ml-auto text-xs text-mute">BO{card.bo} · {fmtDate(card.scheduledAt, lang)}</span>
                      </Link>
                      <Markets markets={matchMarketDefs(L, m, t, mine)} balance={eco?.wallet?.balance ?? null} limits={limits} />
                    </div>
                  );
                })}
              </div>
            ) : <EmptyState icon={<Coins className="size-7" />} title={t.coins.marketsEmpty} />}
          </Panel>
          {champ.options.length > 1 && (
            <Panel className="p-5 sm:p-6">
              <SectionTitle title={<span className="flex items-center gap-2"><Trophy className="size-5 text-gold" />{t.coins.champion}</span>} sub={t.coins.championLead} />
              <Markets markets={[champDef]} balance={eco?.wallet?.balance ?? null} limits={limits} compact />
            </Panel>
          )}
        </div>

        {eco && (
          <div className="space-y-6">
            <Panel className="p-5">
              <SectionTitle title={t.coins.predictions} />
              {eco.preds.length ? (
                <ul className="space-y-2 text-sm">
                  {eco.preds.map((p) => (
                    <li key={p.id} className="tile px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2"><span className="truncate">{matchName(p.matchId)}</span><Badge tone={statusTone(p.status)}>{(t.status as Record<string, string>)[p.status]}</Badge></div>
                      <div className="mt-1 flex justify-between text-xs text-mute"><span>{selectionName(p)} @ <span className="nums">{Number(p.odds).toFixed(2)}</span></span><span className="nums">{fmtNum(p.stake, lang)} → {fmtNum(p.potentialPayout, lang)}</span></div>
                    </li>
                  ))}
                </ul>
              ) : <p className="py-4 text-center text-sm text-mute">{t.coins.noPredictions}</p>}
            </Panel>
            {xbets.length > 0 && (
              <Panel className="p-5">
                <SectionTitle title={t.express.mine} />
                <ul className="space-y-2 text-sm">
                  {xbets.map((b) => (
                    <li key={b.id} className="tile px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2"><span>{b.legs.length} {t.express.legs} @ <b className="nums text-violet">{Number(b.odds).toFixed(2)}</b></span><Badge tone={statusTone(b.status)}>{(t.status as Record<string, string>)[b.status]}</Badge></div>
                      <ul className="mt-2 space-y-1">{b.legs.map((l) => (
                        <li key={l.id} className="flex items-center gap-2 text-xs"><span className={cx('size-1.5 flex-none rounded-full', l.status === 'WON' ? 'bg-win' : l.status === 'LOST' ? 'bg-loss' : l.status === 'VOID' ? 'bg-faint' : 'bg-violet')} /><span className="min-w-0 flex-1 truncate text-mute">{l.title}: <span className="text-snow">{l.pick}</span></span><span className="nums text-mute">{Number(l.odds).toFixed(2)}</span></li>
                      ))}</ul>
                      <div className="mt-1.5 text-right text-xs text-mute nums">{fmtNum(b.stake, lang)} → {fmtNum(b.status === 'OPEN' ? b.potentialPayout : b.payout ?? 0, lang)}</div>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            <Panel className="p-5">
              <SectionTitle title={t.coins.history} />
              {eco.txs.length ? (
                <ul className="divide-y divide-frost/[0.06] text-sm">
                  {eco.txs.map((x) => (
                    <li key={x.id} className="flex items-center gap-3 py-2">
                      <span className="min-w-0 flex-1"><span className="block truncate">{(t.coins.categories as Record<string, string>)[x.category]}</span><span className="block truncate text-xs text-faint">{fmtDate(x.createdAt, lang)} · {x.reason}</span></span>
                      <span className={cx('nums font-semibold', x.amount > 0 ? 'text-win' : 'text-loss')}>{x.amount > 0 ? '+' : ''}{fmtNum(x.amount, lang)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="py-4 text-center text-sm text-mute">{t.coins.noTx}</p>}
            </Panel>
          </div>
        )}
      </div>
    </div>
  );
}
