import { liveView } from '@/server/live-core';
import { relayToken } from '@/server/live';
import { RelayBookmark } from '@/components/admin/relay-bookmark';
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
  const relay = !closed && m.teamAId && m.teamBId && user.permissions.has('matches.results') ? await relayToken(m.id) : null;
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

      {!closed && user.permissions.has('matches.results') && m.teamAId && m.teamBId && (() => {
        const lv = liveView(m, L.settings);
        const cur = lv.active ? { i: lv.mapIndex, a: lv.a, b: lv.b } : { i: 0, a: 0, b: 0 };
        const score = (a: number, b: number, finished = false) => ({ id: m.id, mapIndex: cur.i, a: Math.max(0, a), b: Math.max(0, b), finished });
        const reasonText: Record<string, string> = { ok: lv.mapOpen ? tr(lang, 'Live bets open', 'Лайв-ставки відкриті') : tr(lang, 'Map bets closed (2 rounds left)', 'Ставки на карту закриті (2 раунди до кінця)'), decisive: tr(lang, 'Winner bets closed until level', 'Ставки на переможця закриті до зрівняння'), paused: tr(lang, 'Paused by organisers', 'Призупинено організаторами'), stale: tr(lang, 'No fresh FastCup score — bets paused', 'Немає свіжого рахунку з FastCup — ставки на паузі'), over: tr(lang, 'Match decided', 'Матч вирішено'), disabled: tr(lang, 'Live betting is off in settings', 'Лайв-ставки вимкнені в налаштуваннях'), none: tr(lang, 'Not live yet', 'Ще не наживо') };
        return (
          <Panel className={cx('p-5', m.status === 'LIVE' && 'border-loss/40')}>
            <SectionTitle title={tr(lang, 'Live betting', 'Лайв-ставки')} sub={tr(lang, 'Odds follow the live score; bets close when a team needs 2 rounds and reopen when the score is level or in overtime. If no score arrives for 45 s, live bets pause by themselves.', 'Коефіцієнти змінюються за рахунком; ставки закриваються, коли команді лишається 2 раунди, і відкриваються при рівному рахунку чи в овертаймі. Якщо рахунок не надходить 45 с — лайв-ставки самі стають на паузу.')} />
            <div className="flex flex-wrap items-center gap-3">
              <span className="nums display text-3xl font-bold">{cur.a}<span className="mx-1 text-faint">:</span>{cur.b}</span>
              <div className="min-w-0 flex-1 text-sm">
                <p className="text-snow">{tA?.tag ?? 'A'} – {tB?.tag ?? 'B'}{m.bo > 1 ? ` · ${tr(lang, 'map', 'карта')} ${cur.i + 1} · ${tr(lang, 'series', 'серія')} ${lv.mapsA}:${lv.mapsB}` : ''}</p>
                <p className={cx('text-xs', lv.reason === 'ok' && lv.mapOpen ? 'text-win' : 'text-gold')}>{reasonText[lv.reason]}{m.live?.source ? ` · ${m.live.source === 'FASTCUP' ? 'FastCup' : tr(lang, 'manual', 'вручну')}` : ''}{m.live?.fetchedAt ? ` · ${tr(lang, 'read', 'зчитано')} ${fmtDate(new Date(m.live.fetchedAt), lang, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : ''}</p>
                {m.live?.error && <p className="text-xs text-loss">FastCup: {m.live.error}</p>}
              </div>
            </div>
            {relay && (
              <div className="mt-4 rounded-[12px] border border-gold/25 bg-gold/[0.04] p-4">
                <p className="mb-2 text-sm font-semibold text-snow">{tr(lang, 'Automatic score from FastCup', 'Автоматичний рахунок з FastCup')}</p>
                <ol className="mb-3 list-decimal space-y-1 pl-5 text-xs text-mute">
                  <li>{tr(lang, 'Drag the gold button to your bookmarks bar (once per match).', 'Перетягніть золоту кнопку на панель закладок (один раз для цього матчу).')}</li>
                  <li>{tr(lang, 'Open the match page on fastcup.net and click the bookmark.', 'Відкрийте сторінку матчу на fastcup.net і натисніть цю закладку.')}</li>
                  <li>{tr(lang, 'Keep that tab open until the match ends: a small “Appexoft Live” box shows what is being sent.', 'Не закривайте цю вкладку до кінця матчу: у кутку буде віконце «Appexoft Live» з рахунком, що передається.')}</li>
                </ol>
                <RelayBookmark matchId={m.id} token={relay} label={`Appexoft Live · ${tA?.tag ?? 'A'}–${tB?.tag ?? 'B'}`} copyLabel={tr(lang, 'Copy code (for the console)', 'Скопіювати код (для консолі)')} copied={tr(lang, 'Copied', 'Скопійовано')} />
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <AdminAction action="match.live" payload={{ id: m.id }} variant="ghost" label={m.live?.url ? tr(lang, 'FastCup link for viewers', 'Посилання FastCup для глядачів') : tr(lang, 'Add FastCup link for viewers', 'Додати посилання FastCup для глядачів')}
                fields={[{ name: 'url', label: tr(lang, 'FastCup match link', 'Посилання на матч FastCup'), type: 'url', hint: 'https://fastcup.net/cs2/matches/…' }]} initial={{ url: m.live?.url ?? '' }} done="Saved" />
              <AdminAction action="match.live" payload={{ id: m.id, paused: !m.live?.paused }} variant={m.live?.paused ? 'gold' : 'ghost'} label={m.live?.paused ? tr(lang, 'Resume live bets', 'Відновити лайв-ставки') : tr(lang, 'Pause live bets', 'Призупинити лайв-ставки')} done="Saved" />
            </div>
            <p className="mt-4 mb-2 text-xs text-mute">{tr(lang, 'Manual score (if the relay is not running):', 'Рахунок вручну (якщо закладка-транслятор не запущена):')}</p>
            <div className="flex flex-wrap gap-2">
              <AdminAction action="match.live_score" payload={score(cur.a + 1, cur.b)} label={`+1 ${tA?.tag ?? 'A'}`} />
              <AdminAction action="match.live_score" payload={score(cur.a, cur.b + 1)} label={`+1 ${tB?.tag ?? 'B'}`} />
              <AdminAction action="match.live_score" payload={score(cur.a - 1, cur.b)} variant="quiet" label={`−1 ${tA?.tag ?? 'A'}`} />
              <AdminAction action="match.live_score" payload={score(cur.a, cur.b - 1)} variant="quiet" label={`−1 ${tB?.tag ?? 'B'}`} />
              {m.bo > 1 && <AdminAction action="match.live_score" payload={score(cur.a, cur.b, true)} disabled={cur.a === cur.b} label={tr(lang, 'Map finished', 'Карта завершена')} confirm={tr(lang, `Finish map ${cur.i + 1} at ${cur.a}:${cur.b}?`, `Завершити карту ${cur.i + 1} з рахунком ${cur.a}:${cur.b}?`)} />}
            </div>
            <p className="mt-3 text-xs text-faint">{tr(lang, 'Final results and payouts still come from the map import / result confirmation below.', 'Остаточний результат і виплати — як і раніше, через імпорт карт / підтвердження результату нижче.')}</p>
          </Panel>
        );
      })()}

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
                    {([['knifeKills', tr(lang, 'Knife kills', 'Кіли ножем')], ['zeusKills', tr(lang, 'Zeus kills', 'Кіли з Zeus')]] as const).map(([k, l]) => (
                      <span key={k}>{l}: <b className={cx('nums', mp[k] == null ? 'text-gold' : 'text-snow')}>{mp[k] ?? '?'}</b></span>
                    ))}
                    {canStats && <AdminAction action="match.map_events" payload={{ mapId: mp.id }} label={tr(lang, 'Enter', 'Вказати')}
                      initial={{ knifeKills: mp.knifeKills, zeusKills: mp.zeusKills }}
                      fields={[{ name: 'knifeKills', label: tr(lang, 'Knife kills on the map', 'Кілів ножем на мапі'), type: 'number', nullable: true }, { name: 'zeusKills', label: tr(lang, 'Zeus kills on the map', 'Кілів з Zeus на мапі'), type: 'number', nullable: true }]} />}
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
        <SectionTitle title={t.predict.props} sub={tr(lang, 'Fun bets settle automatically from the FastCup stats and round history. Only knife and Zeus need you: enter the two numbers per map above (unentered ones are refunded 24 h after the match). Custom bets — set the outcome here.', 'Фан-ставки рахуються самі зі статистики й історії раундів FastCup. Вручну — лише ніж і Zeus: впишіть два числа для кожної мапи вище (якщо не вписати, через 24 год після матчу ставки повернуться). Власні ставки — виставте результат тут.')} />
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
