import Link from 'next/link';
import { notFound } from 'next/navigation';
import { desc, eq } from 'drizzle-orm';
import { AdminAction, SettingsForm } from '@/components/admin/kit';
import { FastcupImport, ManualMap, StatCorrection } from '@/components/admin/match-tools';
import { NoAccess } from '@/components/admin/no-access';
import { matchTitle, StatusBadge } from '@/components/league';
import { Badge, cx, PageHeader, Panel, SectionTitle } from '@/components/ui/basic';
import { db, schema } from '@/db';
import { getDict } from '@/i18n/server';
import { fmtDate } from '@/lib/format';
import { adminPage, tr } from '@/server/admin-guard';
import { seriesSummary } from '@/server/tournament/data';
import { mapsToWin } from '@/server/tournament/formats';
import { league } from '@/server/views';

export default async function MatchAdmin({ params }: { params: Promise<{ id: string }> }) {
  const { user, allowed } = await adminPage('matches.results');
  if (!allowed) return <NoAccess />;
  const { id } = await params;
  const { t, lang } = await getDict();
  const L = await league();
  const m = L?.data.matches.find((x) => x.id === id);
  if (!L || !m) notFound();
  const tA = m.teamAId ? L.teamById.get(m.teamAId) : null, tB = m.teamBId ? L.teamById.get(m.teamBId) : null;
  const roster = (teamId: string | null) => L.players.filter((p) => p.teamId === teamId).map((p) => ({ id: p.id, nickname: p.nickname }));
  const rA = roster(m.teamAId), rB = roster(m.teamBId);
  const sum = seriesSummary(m);
  const stats = L.data.stats.filter((s) => s.matchId === m.id);
  const logs = await db.select().from(schema.syncLogs).where(eq(schema.syncLogs.matchId, m.id)).orderBy(desc(schema.syncLogs.createdAt)).limit(10);
  const closed = m.status === 'COMPLETED' || m.status === 'CANCELLED';
  const canManage = user.permissions.has('tournament.manage'), canStats = user.permissions.has('stats.manage');
  const allTeams = L.teams.filter((x) => x.status === 'APPROVED').map((x) => ({ value: x.id, label: x.name }));
  return (
    <div className="space-y-6">
      <PageHeader title={`${tA?.name ?? 'TBD'} vs ${tB?.name ?? 'TBD'}`} lead={`${matchTitle({ ...m, stageType: m.stage?.type }, t)} · BO${m.bo} · ${fmtDate(m.scheduledAt, lang)}`}>
        <div className="flex items-center gap-2"><StatusBadge status={m.status} /><Link href={`/matches/${m.id}`} className="text-sm text-violet hover:underline">{tr(lang, 'Public page', 'Публічна сторінка')}</Link></div>
      </PageHeader>

      {!closed && canManage && (
        <Panel className="p-5">
          <SectionTitle title={tr(lang, 'Schedule & status', 'Розклад і статус')} />
          <SettingsForm action="match.update" payload={{ id: m.id }} columns={3}
            initial={{ scheduledAt: m.scheduledAt?.toISOString() ?? null, status: m.status, bo: String(m.bo), lobbyUrl: m.lobbyUrl ?? '', notes: m.notes ?? '', predictionsOpen: m.predictionsOpen, teamAId: m.teamAId ?? '', teamBId: m.teamBId ?? '' }}
            fields={[
              { name: 'scheduledAt', label: tr(lang, 'Start time (predictions lock then)', 'Час старту (прогнози закриваються)'), type: 'datetime' },
              { name: 'status', label: t.common.status, type: 'select', options: ['UPCOMING', 'LIVE', 'POSTPONED'].map((s) => ({ value: s, label: (t.status as Record<string, string>)[s] })) },
              { name: 'bo', cast: 'number', label: 'Best of', type: 'select', options: [1, 3, 5].map((b) => ({ value: String(b), label: `BO${b}` })) },
              { name: 'lobbyUrl', label: tr(lang, 'Lobby link (https)', 'Посилання на лобі (https)'), type: 'url' }, { name: 'notes', label: tr(lang, 'Notes', 'Нотатки'), cast: 'emptyNull' },
              { name: 'predictionsOpen', label: tr(lang, 'Predictions open', 'Прогнози відкрито'), type: 'checkbox', cast: 'bool' },
              ...(m.status === 'UPCOMING' ? [{ name: 'teamAId', label: 'Team A', type: 'select' as const, options: allTeams, onlyIfChanged: true }, { name: 'teamBId', label: 'Team B', type: 'select' as const, options: allTeams, onlyIfChanged: true }] : []),
            ]} />
        </Panel>
      )}

      <Panel className="p-5">
        <SectionTitle title={tr(lang, 'Maps & results', 'Мапи й результат')} sub={`${tr(lang, 'Series', 'Серія')} ${sum.mapsA}:${sum.mapsB} · ${tr(lang, 'needs', 'потрібно')} ${mapsToWin(m.bo)} ${tr(lang, 'map wins', 'виграних мап')}`} />
        <div className="space-y-4">
          {m.maps.map((mp) => {
            const ms = stats.filter((s) => s.mapId === mp.id);
            return (
              <div key={mp.id} className="tile p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                  <Badge tone="frost">#{mp.order}</Badge><span className="font-semibold">{mp.mapName}</span><span className="nums">{tA?.tag} {mp.scoreA}:{mp.scoreB} {tB?.tag}</span><Badge>{mp.source}</Badge>
                  {mp.fastcupUrl && <a href={mp.fastcupUrl} target="_blank" rel="noreferrer" className="text-xs text-violet">FastCup</a>}
                  {!closed && (
                    <span className="ml-auto flex gap-1.5">
                      {mp.source !== 'FORFEIT' && <AdminAction action="match.swap_map" payload={{ mapId: mp.id }} label={tr(lang, 'Swap sides', 'Поміняти сторони')} confirm={tr(lang, 'Swaps the score and moves player rows to the other team.', 'Міняє рахунок і переносить гравців на іншу сторону.')} />}
                      <AdminAction action="match.delete_map" payload={{ mapId: mp.id }} label={t.common.delete} variant="danger" fields={[{ name: 'reason', label: t.common.reason, required: true }]} initial={{ reason: '' }} />
                    </span>
                  )}
                </div>
                {mp.source !== 'FORFEIT' && (
                  <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                    <span className="text-mute">{tr(lang, 'Fun-bet events', 'Події для фан-ставок')}:</span>
                    {([['knifeKills', tr(lang, 'Knife kills', 'Кіли ножем')], ['zeusKills', tr(lang, 'Zeus kills', 'Кіли з Zeus')], ['fireKills', tr(lang, 'Burned (molotov)', 'Згоріли в молотові')]] as const).map(([k, l]) => (
                      <span key={k}>{l}: <b className={cx('nums', mp[k] == null ? 'text-gold' : 'text-snow')}>{mp[k] ?? '?'}</b></span>
                    ))}
                    {canStats && <AdminAction action="match.map_events" payload={{ mapId: mp.id }} label={tr(lang, 'Enter', 'Вказати')}
                      initial={{ knifeKills: mp.knifeKills, zeusKills: mp.zeusKills, fireKills: mp.fireKills }}
                      fields={[{ name: 'knifeKills', label: tr(lang, 'Knife kills on the map', 'Кілів ножем на мапі'), type: 'number', nullable: true }, { name: 'zeusKills', label: tr(lang, 'Zeus kills on the map', 'Кілів з Zeus на мапі'), type: 'number', nullable: true }, { name: 'fireKills', label: tr(lang, 'Deaths in molotov/incendiary', 'Смертей від молотова/запалки'), type: 'number', nullable: true }]} />}
                  </div>
                )}
                {ms.length > 0 && (
                  <div className="overflow-x-auto scrollbar-thin">
                    <table className="w-full min-w-[640px] text-xs">
                      <thead><tr className="text-mute">{['', 'Player', 'K', 'D', 'A', 'ADR', 'HS', 'AWP', 'Util', 'Rating', ''].map((h, i) => <th key={i} className="px-1.5 py-1 text-left font-medium">{h}</th>)}</tr></thead>
                      <tbody>{ms.sort((a, b) => a.side.localeCompare(b.side)).map((s) => (
                        <tr key={s.id} className="border-t border-frost/[0.05]">
                          <td className="px-1.5">{s.side === 'A' ? tA?.tag : tB?.tag}</td>
                          <td className={cx('px-1.5 py-1', !s.playerId && 'text-gold')}>{s.playerId ? L.playerById.get(s.playerId)?.nickname : `${s.sourceNick} (unlinked)`}{s.manuallyCorrected && <span className="ml-1 text-faint">✎</span>}</td>
                          <td className="nums px-1.5">{s.kills}</td><td className="nums px-1.5">{s.deaths}</td><td className="nums px-1.5">{s.assists}</td><td className="nums px-1.5">{Math.round(s.adr)}</td><td className="nums px-1.5">{Math.round(s.hsPct)}%</td>
                          <td className="nums px-1.5">{s.awpKills ?? '—'}</td><td className="nums px-1.5">{s.utilityDamage ?? '—'}</td><td className="nums px-1.5 font-semibold">{s.rating.toFixed(2)}</td>
                          <td className="px-1.5">{canStats && <StatCorrection stat={{ id: s.id, playerId: s.playerId, nick: s.sourceNick, kills: s.kills, deaths: s.deaths, assists: s.assists, adr: s.adr, hsPct: s.hsPct, awpKills: s.awpKills, rifleKills: s.rifleKills, pistolKills: s.pistolKills, utilityDamage: s.utilityDamage, clutchesWon: s.clutchesWon, firstKills: s.firstKills }} roster={s.side === 'A' ? rA : rB} />}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
          {!closed && m.teamAId && m.teamBId && m.maps.length < m.bo && !sum.decided && (
            <div className="space-y-4 border-t border-frost/[0.06] pt-4">
              <FastcupImport matchId={m.id} />
              <ManualMap matchId={m.id} mapPool={L.tournament.settings.mapPool} rosterA={rA} rosterB={rB} teamA={tA?.name ?? 'A'} teamB={tB?.name ?? 'B'} />
            </div>
          )}
        </div>
      </Panel>

      <Panel className="p-5">
        <SectionTitle title={tr(lang, 'Decision', 'Рішення')} />
        <div className="flex flex-wrap gap-2">
          {!closed && sum.decided && <AdminAction action="match.confirm" payload={{ matchId: m.id }} label={tr(lang, 'Confirm result', 'Підтвердити результат')} variant="primary" size="md"
            confirm={tr(lang, `${sum.winner === m.teamAId ? tA?.name : tB?.name} win ${Math.max(sum.mapsA, sum.mapsB)}-${Math.min(sum.mapsA, sum.mapsB)}. Confirming advances the bracket, settles predictions and updates stats, awards and achievements.`, `${sum.winner === m.teamAId ? tA?.name : tB?.name} перемагають ${Math.max(sum.mapsA, sum.mapsB)}-${Math.min(sum.mapsA, sum.mapsB)}. Підтвердження просуває сітку, розраховує прогнози й оновлює статистику.`)} done="Confirmed" />}
          {!closed && m.teamAId && m.teamBId && <AdminAction action="match.forfeit" payload={{ matchId: m.id }} label={t.matches.forfeit} variant="ghost" size="md" fields={[{ name: 'winnerId', label: tr(lang, 'Winner', 'Переможець'), type: 'select', options: [{ value: m.teamAId, label: tA!.name }, { value: m.teamBId, label: tB!.name }] }, { name: 'reason', label: t.common.reason, type: 'textarea', required: true }]} initial={{ winnerId: m.teamAId, reason: '' }} />}
          {!closed && canManage && m.stage?.type !== 'PLAYOFF' && <AdminAction action="match.cancel" payload={{ matchId: m.id }} label={tr(lang, 'Cancel match (refund predictions)', 'Скасувати матч (повернути ставки)')} variant="danger" size="md" fields={[{ name: 'reason', label: t.common.reason, type: 'textarea', required: true }]} initial={{ reason: '' }} />}
          {m.status === 'COMPLETED' && <AdminAction action="match.reopen" payload={{ matchId: m.id }} label={tr(lang, 'Reopen result (dispute)', 'Відкрити результат (спір)')} variant="danger" size="md" fields={[{ name: 'reason', label: t.common.reason, type: 'textarea', required: true }]} initial={{ reason: '' }}
            confirm={tr(lang, 'Only possible while nothing depends on the result: no settled predictions and the next match has not started.', 'Можливо, лише поки від результату нічого не залежить: прогнози не розраховано, наступний матч не почався.')} />}
          {m.status === 'COMPLETED' && canStats && stats.some((s) => s.playerId) && (
            <AdminAction action="match.approve_mvp" payload={{ matchId: m.id }} label={m.mvpApproved ? tr(lang, 'Change MVP', 'Змінити MVP') : tr(lang, 'Approve MVP', 'Затвердити MVP')} size="md"
              fields={[{ name: 'playerId', label: 'MVP', type: 'select', options: [...new Set(stats.filter((s) => s.playerId).map((s) => s.playerId!))].map((pid) => ({ value: pid, label: L.playerById.get(pid)?.nickname ?? pid })) }]} initial={{ playerId: m.mvpPlayerId ?? stats.find((s) => s.playerId)?.playerId }} />
          )}
        </div>
        {m.mvpPlayerId && <p className="mt-3 text-sm text-mute">MVP: <span className="text-snow">{L.playerById.get(m.mvpPlayerId)?.nickname}</span> {m.mvpApproved ? <Badge tone="win">approved</Badge> : <Badge>auto</Badge>}</p>}
      </Panel>

      <Panel className="p-5">
        <SectionTitle title={t.predict.props} sub={tr(lang, 'All default bets settle automatically: ace, overtime and 25+ kills from the stats; knife, Zeus and molotov from the map events above (enter the three numbers per map). Custom bets — set the outcome here.', 'Усі стандартні ставки розраховуються самі: ейс, овертайм і 25+ кілів — зі статистики; ніж, Zeus і молотов — з подій мапи вище (три числа на мапу). Власні ставки — виставте результат тут.')} />
        <ul className="divide-y divide-white/5">{m.props.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1 text-sm">{lang === 'uk' ? p.titleUk : p.titleEn} <span className="nums text-mute">· {t.predict.yes} {Number(p.oddsYes).toFixed(2)} / {t.predict.no} {Number(p.oddsNo).toFixed(2)}</span>{p.auto && <Badge>auto</Badge>}</span>
            {p.result ? <Badge tone={p.result === 'YES' ? 'win' : p.result === 'NO' ? 'loss' : 'neutral'}>{p.result === 'YES' ? t.predict.yes : p.result === 'NO' ? t.predict.no : 'VOID'}</Badge> : (
              <span className="flex gap-1.5">
                <AdminAction action="prop.resolve" payload={{ propId: p.id, result: 'YES' }} label={t.predict.yes} confirm={tr(lang, 'Pays out every YES bet.', 'Виплатить усім, хто ставив «Так».')} />
                <AdminAction action="prop.resolve" payload={{ propId: p.id, result: 'NO' }} label={t.predict.no} confirm={tr(lang, 'Pays out every NO bet.', 'Виплатить усім, хто ставив «Ні».')} />
                <AdminAction action="prop.resolve" payload={{ propId: p.id, result: 'VOID' }} label={tr(lang, 'Void', 'Повернути')} variant="quiet" confirm={tr(lang, 'Refunds all stakes.', 'Поверне всі ставки.')} />
                <AdminAction action="prop.save" payload={{ id: p.id, matchId: m.id }} label={tr(lang, 'Edit', 'Змінити')} variant="quiet" initial={{ titleUk: p.titleUk, titleEn: p.titleEn, oddsYes: Number(p.oddsYes), oddsNo: Number(p.oddsNo) }}
                  fields={[{ name: 'titleUk', label: 'Назва (UA)', required: true }, { name: 'titleEn', label: 'Title (EN)', required: true }, { name: 'oddsYes', label: t.predict.yes, type: 'number', cast: 'number' }, { name: 'oddsNo', label: t.predict.no, type: 'number', cast: 'number' }]} />
              </span>)}
          </li>))}</ul>
        {!closed && <div className="mt-3"><AdminAction action="prop.save" payload={{ matchId: m.id }} label={tr(lang, 'Add a fun bet', 'Додати фан-ставку')} initial={{ titleUk: '', titleEn: '', oddsYes: 2, oddsNo: 1.7 }}
          fields={[{ name: 'titleUk', label: 'Назва (UA)', required: true }, { name: 'titleEn', label: 'Title (EN)', required: true }, { name: 'oddsYes', label: t.predict.yes, type: 'number', cast: 'number' }, { name: 'oddsNo', label: t.predict.no, type: 'number', cast: 'number' }]} /></div>}
      </Panel>

      {logs.length > 0 && (
        <Panel className="p-5"><SectionTitle title={t.admin.integrations} />
          <ul className="space-y-1 text-xs">{logs.map((l) => <li key={l.id} className="flex gap-2"><Badge tone={l.status === 'SUCCESS' ? 'win' : l.status === 'ERROR' ? 'loss' : 'neutral'}>{l.status}</Badge><span className="text-mute">{fmtDate(l.createdAt, lang)}</span><span className="truncate">{l.message}</span></li>)}</ul>
        </Panel>
      )}
    </div>
  );
}
