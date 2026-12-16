// Shared server components for league data: match cards, standings, activity, player rows.
import Link from 'next/link';
import { Crown, Trophy } from 'lucide-react';
import { getDict } from '@/i18n/server';
import { fmtDate, fmtRel } from '@/lib/format';
import type { MatchCard, PlayerLite, TeamLite } from '@/server/views';
import type { StandingRow } from '@/server/tournament/formats';
import { Avatar, Badge, cx, statusTone, TeamLogo } from './ui/basic';

// Localised match title from stage, round and stored label (Swiss pool such as "1-0", or bracket round name).
export function matchTitle(m: { isFinal: boolean; isThirdPlace: boolean; stageType?: string | null; round: number; label: string | null }, t: Awaited<ReturnType<typeof getDict>>['t']) {
  if (m.isFinal) return t.tournament.final;
  if (m.isThirdPlace) return t.tournament.third;
  if (m.stageType === 'PLAYOFF') {
    if (m.label === 'Semi-final') return t.tournament.semi;
    if (m.label === 'Quarter-final') return t.tournament.quarter;
    const n = m.label?.match(/Round of (\d+)/)?.[1];
    return n ? t.tournament.roundOf.replace('{n}', n).replace('{h}', String(Number(n) / 2)) : m.label ?? t.tournament.playoffs;
  }
  if (m.label && /^[A-H]$/.test(m.label)) return `${t.tournament.group} ${m.label}, ${t.tournament.round.toLowerCase()} ${m.round}`;
  return `${t.tournament.round} ${m.round}${m.label && /^\d+-\d+$/.test(m.label) ? ` (${m.label})` : ''}`;
}

export async function StatusBadge({ status }: { status: string }) {
  const { t } = await getDict();
  return <Badge tone={statusTone(status)} dot={status === 'LIVE'}>{(t.status as Record<string, string>)[status] ?? status}</Badge>;
}

export async function MatchRow({ m, compact }: { m: MatchCard; compact?: boolean }) {
  const { t, lang } = await getDict();
  const done = m.status === 'COMPLETED';
  const side = (team: TeamLite | null, maps: number, won: boolean, right?: boolean) => (
    <div className={cx('flex min-w-0 flex-1 items-center gap-2.5', right && 'flex-row-reverse text-right')}>
      <TeamLogo team={team} size={compact ? 28 : 34} />
      <span className={cx('truncate font-medium', done && !won && 'text-mute')}>{team?.name ?? t.common.tbd}</span>
      {done && <span className={cx('nums ml-auto text-lg font-semibold', right && 'ml-0 mr-auto', won ? 'text-snow' : 'text-faint')}>{maps}</span>}
    </div>
  );
  return (
    <Link href={`/matches/${m.id}`} className="tile group flex flex-col gap-2 px-3.5 py-3 transition-colors hover:border-frost/20 hover:bg-ink/60 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex shrink-0 items-center gap-2 text-xs text-mute sm:w-36 sm:flex-col sm:items-start sm:gap-1">
        <span>{matchTitle(m, t)}</span>
        <span className="text-faint">{m.status === 'COMPLETED' ? fmtDate(m.completedAt, lang) : fmtDate(m.scheduledAt, lang)}</span>
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {side(m.teamA, m.mapsA, m.winnerId === m.teamA?.id)}
        <span className="shrink-0 text-xs text-faint">{done ? ':' : t.common.vs}</span>
        {side(m.teamB, m.mapsB, m.winnerId === m.teamB?.id, true)}
      </div>
      <div className="flex shrink-0 items-center gap-2 sm:w-44 sm:justify-end">
        {m.odds && m.odds.open && !compact && <span className="nums text-xs text-mute">{m.odds.a.toFixed(2)} / {m.odds.b.toFixed(2)}</span>}
        <Badge tone="neutral">BO{m.bo}</Badge>
        <StatusBadge status={m.status} />
      </div>
    </Link>
  );
}

export async function StandingsTable({ rows, teams, type, limit }: { rows: StandingRow[]; teams: Map<string, TeamLite>; type: 'SWISS' | 'ROUND_ROBIN'; limit?: number }) {
  const { t } = await getDict();
  const list = limit ? rows.slice(0, limit) : rows;
  return (
    <div className="overflow-x-auto scrollbar-thin">
      <table className="w-full min-w-[520px] text-sm">
        <thead><tr className="text-left text-xs text-mute">
          <th className="w-10 py-2 pl-2 font-medium">#</th><th className="py-2 font-medium">{t.common.team}</th>
          <th className="nums py-2 text-center font-medium">{t.tournament.record}</th>
          {type === 'ROUND_ROBIN' && <th className="py-2 text-center font-medium">{t.tournament.points}</th>}
          <th className="py-2 text-center font-medium">{type === 'SWISS' ? t.tournament.buchholz : t.tournament.mapDiff}</th>
          <th className="py-2 text-center font-medium">{t.tournament.roundDiff}</th>
          <th className="py-2 pr-2 text-right font-medium">{t.common.status}</th>
        </tr></thead>
        <tbody>
          {list.map((r) => {
            const team = teams.get(r.teamId);
            return (
              <tr key={r.teamId} className="border-t border-frost/[0.06]">
                <td className="nums py-2.5 pl-2 text-mute">{r.position}</td>
                <td className="py-2.5"><Link href={`/teams/${r.teamId}`} className="flex items-center gap-2.5 hover:text-violet"><TeamLogo team={team ?? null} size={26} /><span className="font-medium">{team?.name}</span></Link></td>
                <td className="nums py-2.5 text-center">{r.wins}–{r.losses}</td>
                {type === 'ROUND_ROBIN' && <td className="nums py-2.5 text-center font-semibold">{r.points}</td>}
                <td className="nums py-2.5 text-center text-mute">{type === 'SWISS' ? (r.buchholz > 0 ? `+${r.buchholz}` : r.buchholz) : r.mapDiff}</td>
                <td className={cx('nums py-2.5 text-center', r.roundDiff > 0 ? 'text-win' : r.roundDiff < 0 ? 'text-loss' : 'text-mute')}>{r.roundDiff > 0 ? `+${r.roundDiff}` : r.roundDiff}</td>
                <td className="py-2.5 pr-2 text-right">{type === 'SWISS' ? <Badge tone={statusTone(r.status)}>{t.status[r.status]}</Badge> : null}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export async function ActivityFeed({ items }: { items: { id: string; message: string; messageUk: string; link: string | null; type: string; createdAt: Date }[] }) {
  const { t, lang } = await getDict();
  if (!items.length) return <p className="py-6 text-center text-sm text-mute">{t.home.activityEmpty}</p>;
  const icon = (type: string) => (type === 'champion' ? <Trophy className="size-3.5 text-gold" /> : type === 'mvp' ? <Crown className="size-3.5 text-gold" /> : <span className={cx('size-1.5 rounded-full', type === 'live' ? 'bg-live' : type === 'achievement' ? 'bg-frost' : 'bg-violet')} />);
  return (
    <ol className="relative space-y-0.5 before:absolute before:bottom-2 before:left-[11px] before:top-2 before:w-px before:bg-frost/10">
      {items.map((a) => {
        const body = <><span className="relative z-10 grid size-6 shrink-0 place-items-center rounded-full bg-ink-2 ring-4 ring-ink">{icon(a.type)}</span>
          <span className="min-w-0 flex-1"><span className="block text-sm leading-snug">{lang === 'uk' ? a.messageUk : a.message}</span><span className="text-[11px] text-faint">{fmtRel(a.createdAt, lang)}</span></span></>;
        return <li key={a.id}>{a.link ? <Link href={a.link} className="flex gap-3 rounded-lg py-1.5 hover:bg-white/[0.02]">{body}</Link> : <div className="flex gap-3 py-1.5">{body}</div>}</li>;
      })}
    </ol>
  );
}

export function PlayerChip({ p, size = 32, sub }: { p: Pick<PlayerLite, 'id' | 'nickname' | 'avatarUrl'> & { teamName?: string | null }; size?: number; sub?: React.ReactNode }) {
  return (
    <Link href={`/players/${p.id}`} className="flex min-w-0 items-center gap-2.5 hover:text-violet">
      <Avatar src={p.avatarUrl} name={p.nickname} size={size} />
      <span className="min-w-0"><span className="block truncate font-medium">{p.nickname}</span>{(sub ?? p.teamName) && <span className="block truncate text-xs text-mute">{sub ?? p.teamName}</span>}</span>
    </Link>
  );
}
