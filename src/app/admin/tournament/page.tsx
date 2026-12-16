import { AdminAction, SettingsForm } from '@/components/admin/kit';
import { NoAccess } from '@/components/admin/no-access';
import { SeedEditor, SwissRound } from '@/components/admin/tournament-tools';
import { StandingsTable } from '@/components/league';
import { Badge, PageHeader, Panel, SectionTitle } from '@/components/ui/basic';
import { getDict } from '@/i18n/server';
import { adminPage, tr } from '@/server/admin-guard';
import { previewSwissRound } from '@/server/tournament/engine';
import { league } from '@/server/views';

export default async function TournamentAdmin() {
  const { allowed } = await adminPage('tournament.manage');
  if (!allowed) return <NoAccess />;
  const { t, lang } = await getDict();
  const L = await league();
  if (!L) return null;
  const T = L.tournament;
  const s = T.settings;
  const approved = L.teams.filter((x) => x.status === 'APPROVED').sort((a, b) => (a.seed ?? 999) - (b.seed ?? 999));
  const started = T.status === 'ONGOING' || T.status === 'COMPLETED';
  const swiss = L.data.stages.find((x) => x.type === 'SWISS' && x.status === 'ACTIVE');
  let preview: Awaited<ReturnType<typeof previewSwissRound>> | null = null; let previewError: string | null = null;
  if (swiss) { try { preview = await previewSwissRound(T.id); } catch (e) { previewError = (e as { code?: string }).code ?? (e as Error).message; } }
  const playoff = L.data.stages.find((x) => x.type === 'PLAYOFF');
  const canPlayoffs = playoff && !L.data.matches.some((m) => m.stageId === playoff.id) && L.standings?.finished;
  const fmts = Object.entries(t.tournament.formats).map(([value, label]) => ({ value, label }));
  return (
    <div className="space-y-6">
      <PageHeader title={T.name}><Badge tone="frost">{(t.status as Record<string, string>)[T.status]}</Badge></PageHeader>

      <Panel className="p-5">
        <SectionTitle title={tr(lang, 'Tournament settings', 'Налаштування турніру')} sub={started ? tr(lang, 'Format is locked after the start; dates and best-of for future matches can still change.', 'Після старту формат зафіксовано; дати й best-of майбутніх матчів можна змінювати.') : undefined} />
        <SettingsForm action="tournament.update" payload={{ id: T.id }} columns={3}
          initial={{ name: T.name, format: T.format, registrationDeadline: T.registrationDeadline?.toISOString() ?? null, startAt: T.startAt?.toISOString() ?? null, playoffsAt: T.playoffsAt?.toISOString() ?? null, finalAt: T.finalAt?.toISOString() ?? null,
            teamCount: s.teamCount, teamSize: s.teamSize, swissRounds: s.swissRounds, swissWinsToQualify: s.swissWinsToQualify, swissLossesToEliminate: s.swissLossesToEliminate, qualificationSlots: s.qualificationSlots,
            groupBo: String(s.groupBo), decidingBo: String(s.decidingBo), playoffBo: String(s.playoffBo), finalBo: String(s.finalBo), thirdPlaceMatch: s.thirdPlaceMatch, mapPool: s.mapPool.join(', ') }}
          fields={[
            { name: 'name', label: tr(lang, 'Name', 'Назва') }, ...(started ? [] : [{ name: 'format', label: t.tournament.format, type: 'select' as const, options: fmts }]),
            { name: 'teamCount', label: tr(lang, 'Number of teams', 'Кількість команд'), type: 'number', to: 'settings.teamCount', cast: 'number' },
            { name: 'registrationDeadline', label: t.tournament.deadline, type: 'datetime' }, { name: 'startAt', label: t.tournament.start, type: 'datetime' },
            { name: 'playoffsAt', label: t.tournament.playoffStart, type: 'datetime' }, { name: 'finalAt', label: t.tournament.finalDate, type: 'datetime' },
            { name: 'teamSize', to: 'settings.teamSize', cast: 'number', label: tr(lang, 'Team size', 'Розмір команди'), type: 'number' }, { name: 'swissRounds', to: 'settings.swissRounds', cast: 'number', label: tr(lang, 'Swiss rounds', 'Раундів швейцарки'), type: 'number' },
            { name: 'swissWinsToQualify', to: 'settings.swissWinsToQualify', cast: 'number', label: tr(lang, 'Wins to qualify', 'Перемог для виходу'), type: 'number' }, { name: 'swissLossesToEliminate', to: 'settings.swissLossesToEliminate', cast: 'number', label: tr(lang, 'Losses to be eliminated', 'Поразок до вибування'), type: 'number' },
            { name: 'qualificationSlots', to: 'settings.qualificationSlots', cast: 'number', label: tr(lang, 'Playoff slots', 'Місць у плей-офф'), type: 'number' },
            ...(['groupBo', 'decidingBo', 'playoffBo', 'finalBo'] as const).map((k) => ({ name: k, to: `settings.${k}`, cast: 'number' as const, label: { groupBo: tr(lang, 'Group matches', 'Групові матчі'), decidingBo: tr(lang, 'Deciding Swiss matches', 'Вирішальні матчі швейцарки'), playoffBo: t.tournament.playoffs, finalBo: t.tournament.final }[k], type: 'select' as const, options: [1, 3, 5].map((b) => ({ value: String(b), label: `BO${b}` })) })),
            { name: 'thirdPlaceMatch', label: t.tournament.third, type: 'checkbox', to: 'settings.thirdPlaceMatch', cast: 'bool' }, { name: 'mapPool', label: tr(lang, 'Map pool (comma separated)', 'Пул мап (через кому)'), type: 'textarea', to: 'settings.mapPool', cast: 'list' },
          ]} />
      </Panel>

      {!started && L.tournament.format === 'GROUPS_PLAYOFFS' && (
        <Panel className="p-5">
          <SectionTitle title={tr(lang, 'Group draw', 'Жеребкування груп')} sub={approved.length > 4
            ? tr(lang, '5–6 teams: randomly split into groups A and B. You can redraw until the tournament starts.', '5–6 команд: випадково ділимо на групи A і B. Можна перетягнути заново, поки турнір не стартував.')
            : tr(lang, 'Up to 4 teams play one group (everyone vs everyone), no draw needed.', 'До 4 команд грають однією групою (кожен з кожним), жеребкування не потрібне.')} />
          {approved.length > 4 && <>
            <div className="mb-4 grid gap-3 sm:grid-cols-2">{['A', 'B'].map((g) => (
              <div key={g} className="tile p-4"><h3 className="mb-2 text-sm font-semibold text-frost">{t.tournament.group} {g}</h3>
                <ul className="space-y-1 text-sm">{approved.filter((x) => x.groupLabel === g).map((x) => <li key={x.id}>{x.name}</li>)}</ul>
                {!approved.some((x) => x.groupLabel === g) && <p className="text-sm text-mute">—</p>}</div>))}</div>
            <AdminAction action="groups.draw" label={approved.some((x) => x.groupLabel) ? tr(lang, 'Redraw groups', 'Перетягнути групи') : tr(lang, 'Draw groups', 'Провести жеребкування')} variant="gold" size="md" done="Drawn" />
          </>}
        </Panel>
      )}

      {!started && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel className="p-5"><SectionTitle title={tr(lang, 'Seeding', 'Посів')} sub={`${approved.length} ${tr(lang, 'approved teams', 'схвалених команд')}`} />{approved.length ? <SeedEditor teams={approved} /> : <p className="text-sm text-mute">{t.teams.empty}</p>}</Panel>
          <Panel className="p-5">
            <SectionTitle title={tr(lang, 'Start the tournament', 'Старт турніру')} sub={tr(lang, 'Locks the format, creates stages and (for round robin / playoffs) all fixtures. Every approved team needs a full roster.', 'Фіксує формат, створює етапи і (для кругової / плей-офф) усі матчі. Кожна схвалена команда має мати повний склад.')} />
            <AdminAction action="tournament.start" label={tr(lang, 'Start tournament', 'Розпочати турнір')} variant="primary" size="md" confirm={tr(lang, 'This cannot be undone.', 'Цю дію не можна скасувати.')} done="Started" />
          </Panel>
        </div>
      )}

      {swiss && (
        <Panel className="p-5">
          <SectionTitle title={t.tournament.swiss} />
          {L.standings && <div className="mb-5"><StandingsTable rows={L.standings.rows} teams={L.teamById} type={L.standings.type} /></div>}
          {preview ? <SwissRound key={preview.round} round={preview.round} pairings={preview.pairings} teams={approved} />
            : <p className="text-sm text-mute">{previewError ? (t.errors as Record<string, string>)[previewError] ?? previewError : ''}</p>}
        </Panel>
      )}

      {canPlayoffs && (
        <Panel className="p-5">
          <SectionTitle title={t.tournament.bracket} sub={tr(lang, 'Qualified teams are seeded by final standings (1 vs last).', 'Команди сіються за підсумковою таблицею (1 проти останньої).')} />
          <AdminAction action="playoffs.generate" label={tr(lang, 'Generate playoff bracket', 'Сформувати сітку плей-офф')} variant="primary" size="md" confirm={tr(lang, 'Creates all playoff matches and closes the group stage.', 'Створює всі матчі плей-офф і закриває груповий етап.')} done="Bracket created" />
        </Panel>
      )}

      <Panel className="p-5">
        <SectionTitle title={tr(lang, 'New edition', 'Новий сезон')} sub={tr(lang, 'Starts a fresh tournament as the current one. Past editions stay in the Hall of Fame.', 'Створює новий поточний турнір. Минулі сезони залишаються в Залі слави.')} />
        <AdminAction action="tournament.new_edition" label={tr(lang, 'Create new edition', 'Створити новий сезон')} fields={[{ name: 'name', label: tr(lang, 'Name', 'Назва'), required: true }, { name: 'edition', label: tr(lang, 'Edition (year)', 'Сезон (рік)'), type: 'number' }, { name: 'format', label: t.tournament.format, type: 'select', options: fmts }]}
          initial={{ name: 'Appexoft Christmas CS2 League', edition: T.edition + 1, format: T.format }} confirm={tr(lang, 'The current tournament stops being the active one.', 'Поточний турнір перестане бути активним.')} done="Created" />
      </Panel>
    </div>
  );
}
